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
    tasks = [
        Task("public_discovery", [sys.executable, "scripts/claudia_discovery.py"], priority=100),
        Task("community_discovery", [sys.executable, "scripts/claudia_community_discovery.py"], priority=90),
        Task("transcribe_discovered_media",
             [sys.executable, "scripts/claudia_discovered_media_transcribe.py",
              "--discovery", "claudia-discovery.json", "--community", "claudia-community-discovery.json",
              "--out", "claudia-transcripts", "--limit", "3"],
             ("public_discovery", "community_discovery"), priority=80, max_attempts=1,
             failure_is_nonfatal=True),
    ]
    if supabase_configured:
        tasks.extend([
            Task("queue_discoveries", [sys.executable, "scripts/claudia_workloop.py"],
                 ("public_discovery", "community_discovery"), priority=85),
            Task("process_submissions", [sys.executable, "scripts/claudia_intake_processor.py"],
                 ("queue_discoveries",), priority=75),
            Task("research_batch", [sys.executable, "scripts/claudia_research_executor.py"],
                 ("queue_discoveries",), priority=70),
            Task("draft_and_publish", [sys.executable, "scripts/claudia_draft_writer.py"],
                 ("process_submissions", "research_batch", "transcribe_discovered_media"),
                 priority=95),
        ])
    return tasks
