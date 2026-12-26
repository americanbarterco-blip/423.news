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
import signal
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
    max_attempts: int = 1
    timeout_seconds: int = 180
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
    tasks = [
        Task("public_discovery", [sys.executable, "scripts/claudia_discovery.py"], priority=100, timeout_seconds=150, failure_is_nonfatal=True),
        Task("community_discovery", [sys.executable, "scripts/claudia_community_discovery.py"], priority=90, timeout_seconds=150, failure_is_nonfatal=True),
        Task("transcribe_discovered_media",
             [sys.executable, "scripts/claudia_discovered_media_transcribe.py",
              "--discovery", "claudia-discovery.json", "--community", "claudia-community-discovery.json",
              "--out", "claudia-transcripts", "--limit", "3"],
             ("public_discovery", "community_discovery"), priority=80, max_attempts=1, timeout_seconds=90,
             failure_is_nonfatal=True),
    ]
    if supabase_configured:
        tasks.extend([
            Task("queue_discoveries", [sys.executable, "scripts/claudia_workloop.py"],
                 ("public_discovery", "community_discovery"), priority=85, max_attempts=1, timeout_seconds=120, failure_is_nonfatal=True),
            Task("process_submissions", [sys.executable, "scripts/claudia_intake_processor.py"],
                 ("queue_discoveries",), priority=75, max_attempts=1, timeout_seconds=120, failure_is_nonfatal=True),
            Task("research_batch", [sys.executable, "scripts/claudia_research_executor.py"],
                 ("queue_discoveries",), priority=70, max_attempts=1, timeout_seconds=150, failure_is_nonfatal=True),
            Task("draft_and_publish", [sys.executable, "scripts/claudia_draft_writer.py"],
                 ("process_submissions", "research_batch", "transcribe_discovered_media"),
                 priority=95, max_attempts=1, timeout_seconds=180),
        ])
    return tasks


def run_command(command, capture_output=True, text=True, check=False, timeout=180):
    """Run a task in its own process group so timeouts also kill browser/media children."""
    kwargs = {
        "stdout": subprocess.PIPE if capture_output else None,
        "stderr": subprocess.PIPE if capture_output else None,
        "text": text,
    }
    if os.name == "posix":
        kwargs["start_new_session"] = True
    elif hasattr(subprocess, "CREATE_NEW_PROCESS_GROUP"):
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    process = subprocess.Popen(command, **kwargs)
    try:
        stdout, stderr = process.communicate(timeout=timeout)
    except subprocess.TimeoutExpired as error:
        try:
            if os.name == "posix":
                os.killpg(process.pid, signal.SIGKILL)
            else:
                process.kill()
        except ProcessLookupError:
            pass
        stdout, stderr = process.communicate()
        raise subprocess.TimeoutExpired(command, timeout, output=stdout, stderr=stderr) from error
    result = subprocess.CompletedProcess(command, process.returncode, stdout, stderr)
    if check and result.returncode:
        raise subprocess.CalledProcessError(result.returncode, command, output=stdout, stderr=stderr)
    return result


def _run_task(task: Task, runner: Callable) -> None:
    """Run one task with bounded retries and retain diagnostic output."""
    task.status = "running"
    task.started_at = now()
    attempts_allowed = max(1, int(task.max_attempts))
    for attempt in range(1, attempts_allowed + 1):
        task.attempts = attempt
        try:
            result = runner(task.command, capture_output=True, text=True, check=False, timeout=max(30, int(task.timeout_seconds)))
            task.exit_code = getattr(result, "returncode", 1)
            stdout = str(getattr(result, "stdout", "") or "")
            stderr = str(getattr(result, "stderr", "") or "")
            task.output_tail = (stdout + ("\n" if stdout and stderr else "") + stderr)[-4000:]
            if task.exit_code == 0:
                task.status = "completed"
                task.last_error = None
                break
            task.last_error = (stderr.strip() or stdout.strip() or
                               "Command exited with status " + str(task.exit_code))[-2000:]
        except subprocess.TimeoutExpired as error:
            task.exit_code = None
            task.last_error = "Task exceeded its %s-second timeout; it will be retried on the next scheduled run." % task.timeout_seconds
            task.output_tail = task.last_error
        except Exception as error:  # worker launch errors are recorded and retried
            task.exit_code = None
            task.last_error = (type(error).__name__ + ": " + str(error))[-2000:]
            task.output_tail = task.last_error

        if attempt < attempts_allowed:
            time.sleep(min(8, 2 ** (attempt - 1)))

    if task.status != "completed":
        task.status = "completed_with_warning" if task.failure_is_nonfatal else "failed"
    task.finished_at = now()


def dispatch(tasks: list[Task], runner: Callable = run_command,
             max_parallel: int = MAX_PARALLEL) -> list[Task]:
    """Execute ready DAG nodes concurrently; failed dependencies are escalated."""
    by_id = {task.task_id: task for task in tasks}
    if len(by_id) != len(tasks):
        raise ValueError("Task IDs must be unique")
    for task in tasks:
        missing = set(task.depends_on) - set(by_id)
        if missing:
            raise ValueError(f"{task.task_id} has unknown dependencies: {sorted(missing)}")

    workers = max(1, min(4, int(max_parallel)))
    pending = [task.task_id for task in tasks if task.enabled]
    for task in tasks:
        if not task.enabled:
            task.status = "skipped"
            task.finished_at = now()

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        running = {}
        while pending or running:
            # A failed prerequisite is a terminal escalation, not a silent skip.
            escalated_any = False
            for task_id in list(pending):
                task = by_id[task_id]
                dependencies = [by_id[item] for item in task.depends_on]
                if any(dep.status in {"failed", "escalated", "skipped"} for dep in dependencies):
                    task.status = "escalated"
                    task.last_error = "Blocked by failed dependency: " + ", ".join(
                        dep.task_id for dep in dependencies
                        if dep.status in {"failed", "escalated", "skipped"})
                    task.finished_at = now()
                    pending.remove(task_id)
                    escalated_any = True

            # Propagate dependency failures through the whole DAG before
            # deciding that remaining tasks are cyclic or unresolved.
            if escalated_any:
                continue

            ready = [
                by_id[task_id] for task_id in pending
                if all(by_id[item].status in {"completed", "completed_with_warning"}
                       for item in by_id[task_id].depends_on)
            ]
            ready.sort(key=lambda task: (-task.priority, task.task_id))
            while ready and len(running) < workers:
                task = ready.pop(0)
                pending.remove(task.task_id)
                running[pool.submit(_run_task, task, runner)] = task

            if running:
                done, _ = concurrent.futures.wait(
                    running, return_when=concurrent.futures.FIRST_COMPLETED)
                for future in done:
                    task = running.pop(future)
                    future.result()
            elif pending:
                # Preserve the execution report when a dependency graph cannot advance.
                # Escalate with the exact blocked dependency states instead of aborting
                # before the report artifact is written.
                for task_id in sorted(pending):
                    task = by_id[task_id]
                    states = [item + "=" + by_id[item].status for item in task.depends_on]
                    task.status = "escalated"
                    task.last_error = "Unresolved dependency state: " + ", ".join(states or ["no ready task"])
                    task.finished_at = now()
                    pending.remove(task_id)

    return tasks


def write_report(tasks: list[Task], report_path: Path = REPORT) -> dict:
    report = {"generated_at": now(), "task_count": len(tasks),
              "tasks": [asdict(task) for task in tasks]}
    report_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


def main() -> int:
    supabase_configured = os.getenv("SUPABASE_CONFIGURED", "").strip().lower() in {
        "1", "true", "yes"
    }
    tasks = dispatch(task_plan(supabase_configured))
    report = write_report(tasks)
    summary_path = os.getenv("GITHUB_STEP_SUMMARY")
    if summary_path:
        rows = ["## Claudia task orchestration", "",
                "| Task | Status | Attempts | Error |",
                "|---|---|---:|---|"]
        for task in tasks:
            error = (task.last_error or "").replace("|", "\\|").replace("\n", " ")
            rows.append(f"| {task.task_id} | {task.status} | {task.attempts} | {error} |")
        with open(summary_path, "a", encoding="utf-8") as summary:
            summary.write("\n".join(rows) + "\n")
    failed = [task for task in tasks if task.status in {"failed", "escalated"}]
    print(json.dumps(report, indent=2))
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
