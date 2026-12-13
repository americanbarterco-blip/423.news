# Claudia Newsroom Orchestration — implementation plan

## Purpose

Give Claudia an event-centred newsroom model so that multiple publisher reports, updates, evidence items, media assets, and subtasks can be coordinated as one developing story without assuming that similar headlines describe the same event.

## Core entities

- **Event:** a real-world occurrence with a stable internal ID, working title, geography, event time window, lifecycle state, and editorial owner.
- **Lead:** an incoming report or discovery. A lead may be linked to one event, proposed as a new event, or left unassigned.
- **Evidence:** a retrieved source, official record, document, image, or video with provenance, timestamps, source identity, and review status.
- **Assignment:** a bounded task such as research, corroboration, fact-check, media review, draft, update, or follow-up. Assignments may have parent/child relationships and dependencies.
- **Story:** the editorial output linked to the event and its evidence and assignments.

## Non-negotiable relationship rules

1. Similarity is a suggestion, never an automatic merge. Keep uncertain lead-to-event links pending review.
2. A lead may be associated with an event only with an auditable reason, confidence, and actor/source.
3. Preserve each publisher's original lead and URL; never collapse provenance when grouping.
4. Evidence is linked to the lead and, when known, the event. Media must retain its original source and rights metadata.
5. A story cannot be considered research-ready solely because a task reached a terminal state.
6. Zero-evidence retrieval is blocked/manual-review, not completed.
7. "Research retrieval complete", "fact verified", "editorially approved", and "published" are distinct states.
8. Dependencies prevent drafting from being treated as ready while required research or verification tasks remain open.
9. No bulk deletion, silent merges, or automatic publication is introduced by this foundation.

## Delivery sequence

### Phase 1 — trustworthy task lifecycle
- Do not mark zero-evidence research as completed.
- Keep the task visible as blocked with an actionable explanation.
- Add regression tests for empty and non-empty evidence outcomes.

### Phase 2 — additive event graph
- Add event records and a many-to-many lead/event link table.
- Add event linkage to research tasks and evidence.
- Add task parent/dependency relationships and status indexes.
- Apply RLS and service-role-only write policies consistent with existing admin access.

### Phase 3 — orchestration tools
- Event candidate matching with explainable signals (canonical URL, publisher domain, headline/body similarity, named entities, geography, and time).
- Human-review queue for ambiguous links and possible duplicates.
- Create/list/update event, attach lead/evidence, create dependent assignment, and inspect event timeline tools.
- Idempotent task creation and safe lease/recovery behavior.

### Phase 4 — proof on a small real batch
- Process a small representative set without changing existing task statuses in bulk.
- Verify event links, preserved source provenance, evidence persistence, dependency behavior, retries, and accurate completion state.
- Expand only after measured success.

## Current scope of this change

This change implements Phase 1 only. It does not create event tables, merge leads, change production database schema, alter publication rules, or deploy an Edge Function. The remaining phases require their own schema/security review and integration tests.
