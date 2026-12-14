# Claudia task orchestration

The scheduled newsroom workflow uses `scripts/claudia_orchestrator.py` to coordinate the existing discovery, intake, research, and publishing workers.

## Dispatch plan

- Public RSS/web discovery and community/YouTube discovery are independent and run in parallel.
- Queue intake waits for both discovery tasks to finish.
- Administrator-submitted intake processing and bounded public-source research run in parallel after queue intake.
- Drafting and publishing waits for both intake processing and research to finish.

The dispatcher caps parallel workers, sorts ready work by priority, tracks dependency states, and does not start a dependent task until all prerequisites are complete. If a prerequisite fails or is skipped, dependent work is marked `escalated` instead of being reported as complete.

## Reliability and reporting

- A task records its status, attempt count, start/end timestamps, exit code, output tail, and last error.
- Failed commands receive one bounded retry by default. The task remains failed if the retry also fails.
- The run writes `claudia-orchestration-report.json`, adds a readable summary to the GitHub Actions job summary, and uploads the report as a 30-day artifact.
- Missing Supabase credentials skip database-dependent work explicitly; public discovery can still run.
- The dispatcher coordinates existing workers. It does not replace their domain logic, database task leasing, publishing idempotency, or editorial rules.

## Scope

This is workflow-level scheduling and dispatch. The existing Supabase research-task queue remains the durable per-lead task ledger and lease mechanism. This change does not claim that a task completed merely because it was scheduled; completion requires a zero exit code from its worker process.
