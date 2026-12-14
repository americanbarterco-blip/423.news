#!/usr/bin/env python3
"""Dependency-aware dispatcher for Claudia's scheduled newsroom pipeline.

This coordinates existing workers; it does not replace their business logic or
claim that a worker succeeded when its process exits unsuccessfully.
"""
from __future__ import annotations

import concurrent.futures
import json
import os
import subprocess
import sys
import time
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

REPORT = Path("claudia-orchestration-report.json")
MAX_PARALLEL = max(1, min(4, int(os.getenv("CLAUDIA_ORCHESTRATOR_PARALLELISM", "3"))))


@dataclass
class Task:
    task_id: str
    command: list[str]
    depends_on: tuple[str, ...] = ()
    priority: int = 50
    max_attempts: int = 2
    enabled: bool = True
    failure_is_nonfatal: bool = False
    status: str = "waiting"
    attempts: int = 0
    started_at: str | None = None
    finished_at: str | None = None
    exit_code: int | None = None
    last_error: str | None = None
    output_tail: str = ""


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def task_plan(supabase_configured: bool) -> list[Task]:
    """Return the newsroom DAG; independent discovery tasks can run together."""
    return [
        Task("public_discovery", [sys.executable, "scripts/claudia_discovery.py"], priority=100),
        Task("community_discovery", [sys.executable, "scripts/claudia_community_discovery.py"], priority=90),
        Task("transcribe_discovered_media",
             [sys.executable, "scripts/claudia_discovered_media_transcribe.py",
              "--discovery", "claudia-discovery.json", "--community", "claudia-community-discovery.json",
              "--out", "claudia-transcripts", "--limit", "3"],
             ("public_discovery", "community_discovery"), priority=80, max_attempts=1,
             failure_is_nonfatal=True),
        Task("queue_discoveries", [sys.executable, "scripts/claudia_workloop.py"],
             ("public_discovery", "community_discovery"), priority=85, enabled=supabase_configured),
        Task("process_submissions", [sys.executable, "scripts/claudia_intake_processor.py"],
             ("queue_discoveries",), priority=75, enabled=supabase_configured),
        Task("research_batch", [sys.executable, "scripts/claudia_research_executor.py"],
             ("queue_discoveries",), priority=70, enabled=supabase_configured),
        Task("draft_and_publish", [sys.executable, "scripts/claudia_draft_writer.py"],
             ("process_submissions", "research_batch", "transcribe_discovered_media"),
             priority=95, enabled=supabase_configured),
    ]


def _run_one(task: Task, runner: Callable = subprocess.run) -> Task:
    task.status = "running"
    task.started_at = now()
    for attempt in range(1, task.max_attempts + 1):
        task.attempts = attempt
        try:
            result = runner(task.command, capture_output=True, text=True, check=False, timeout=900)
            task.exit_code = int(result.returncode)
            output = (result.stdout or "") + (result.stderr or "")
            task.output_tail = output[-4000:]
            if result.returncode == 0:
                task.status = "completed"
                task.last_error = None
                break
            task.last_error = f"process exited {result.returncode}"
            if task.output_tail.strip():
                task.last_error += f": {task.output_tail.strip()[-500:]}"
        except subprocess.TimeoutExpired:
            task.exit_code = None
            task.last_error = "process timed out after 900 seconds"
        except Exception as exc:
            task.exit_code = None
            task.last_error = f"{type(exc).__name__}: {exc}"[:500]
        if attempt < task.max_attempts:
            time.sleep(min(30, 2 ** (attempt - 1)))
        else:
            task.status = "completed_with_warning" if task.failure_is_nonfatal else "failed"
    task.finished_at = now()
    return task


def dispatch(tasks: list[Task], runner: Callable = subprocess.run,
             max_parallel: int = MAX_PARALLEL) -> list[Task]:
    """Run ready tasks concurrently; block dependants after any failed prerequisite."""
    by_id = {task.task_id: task for task in tasks}
    if len(by_id) != len(tasks):
        raise ValueError("task IDs must be unique")
    for task in tasks:
        missing = set(task.depends_on) - set(by_id)
        if missing:
            raise ValueError(f"{task.task_id} has unknown dependencies: {sorted(missing)}")

    for task in tasks:
        if not task.enabled:
            task.status = "skipped"

    with concurrent.futures.ThreadPoolExecutor(max_workers=max_parallel) as pool:
        active: dict[concurrent.futures.Future, str] = {}
        while True:
            changed = False
            for task in sorted(tasks, key=lambda item: (-item.priority, item.task_id)):
                if task.status != "waiting":
                    continue
                deps = [by_id[dep].status for dep in task.depends_on]
                if any(status in ("failed", "escalated", "skipped") for status in deps):
                    task.status = "escalated"
                    task.last_error = "dependency did not complete; manual review required"
                    task.finished_at = now()
                    changed = True
                elif all(status in ("completed", "completed_with_warning") for status in deps) and len(active) < max_parallel:
                    future = pool.submit(_run_one, task, runner)
                    active[future] = task.task_id
                    changed = True

            if not active:
                waiting = [t.task_id for t in tasks if t.status == "waiting"]
                if waiting:
                    raise RuntimeError("dependency cycle or unresolved tasks: " + ", ".join(waiting))
                break

            done, _ = concurrent.futures.wait(
                active, return_when=concurrent.futures.FIRST_COMPLETED
            )
            for future in done:
                task_id = active.pop(future)
                try:
                    future.result()
                except Exception as exc:
                    task = by_id[task_id]
                    task.status = "failed"
                    task.last_error = f"dispatcher failure: {type(exc).__name__}: {exc}"[:500]
                    task.finished_at = now()
            if not changed and not done:
                raise RuntimeError("dispatcher made no progress")

    return tasks


def write_report(tasks: list[Task]) -> dict:
    statuses = {t.status for t in tasks}
    if statuses.intersection({"failed", "escalated", "waiting", "running"}):
        overall = "needs_attention"
    elif "completed_with_warning" in statuses:
        overall = "completed_with_warnings"
    else:
        overall = "completed"
    report = {
        "generated_at": now(),
        "parallelism": MAX_PARALLEL,
        "overall_status": overall,
        "tasks": [asdict(task) for task in tasks],
    }
    REPORT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    summary = os.getenv("GITHUB_STEP_SUMMARY")
    if summary:
        lines = ["## Claudia orchestration report", "",
                 f"Overall status: **{report['overall_status']}**", "",
                 "| Task | Status | Attempts | Result |", "|---|---:|---:|---|"]
        for task in tasks:
            detail = task.last_error or (f"exit {task.exit_code}" if task.exit_code is not None else "—")
            lines.append(f"| {task.task_id} | {task.status} | {task.attempts} | {detail.replace('|', '/')} |")
        with open(summary, "a", encoding="utf-8") as stream:
            stream.write("\n".join(lines) + "\n")
    return report


def main() -> int:
    configured = os.getenv("SUPABASE_CONFIGURED", "").lower() == "true"
    tasks = task_plan(configured)
    dispatch(tasks)
    report = write_report(tasks)
    for task in tasks:
        print(f"[{task.status.upper()}] {task.task_id}: attempts={task.attempts}; {task.last_error or 'ok'}")
    return 0 if report["overall_status"] in ("completed", "completed_with_warnings") else 1


if __name__ == "__main__":
    raise SystemExit(main())
