# Claudia Newsroom Orchestration

## Purpose

Give Claudia an event-centred newsroom model so multiple publisher reports, updates, evidence items, media assets, and subtasks can be coordinated as one developing story without assuming similar headlines describe the same event.

## Implemented foundation

- Added event containers in `claudia_story_events`.
- Added many-to-many lead/event relationships in `claudia_event_leads`, with relationship type, confidence, reason, and pending/accepted/rejected review state.
- Added nullable event references to research tasks, evidence, media, and drafts. Existing records are preserved and are not bulk-associated.
- Added parent-task references and `claudia_task_dependencies`.
- Added a cycle-protected dependency RPC.
- Updated the production task-claim function so a task with a blocking prerequisite cannot be claimed until that prerequisite is completed. Stale lease recovery after 30 minutes remains enabled.
- Added Claudia workspace tools to create/list events, search existing leads, propose lead/event links, review a specifically identified pending link, create event-linked/child tasks, and add dependencies.
- Lead/event proposals remain pending by default. Associated evidence/media/drafts/tasks are not moved to an event until the relationship is explicitly accepted.
- Added a guard so zero-evidence research retrieval is recorded as blocked pending further automated source acquisition, not completed or treated as verified.

## Core relationship rules

1. Similarity is a suggestion, never an automatic merge.
2. Preserve every publisher lead and original URL.
3. A lead/event link records its relationship, confidence, reason, review state, and actor.
4. Evidence and media retain their original provenance and rights metadata.
5. Research retrieval, fact verification, and publication are distinct states. Routine eligible stories publish automatically after verification; human approval is not a routine publication state.
6. Dependencies block downstream work until required prerequisite tasks are completed.
7. No bulk deletion or silent merging is introduced. Story publication is handled by the separate autonomous draft-writer pipeline.

## Remaining work before calling the system fully complete

- Add an admin-facing event review board and timeline UI.
- Add robust event candidate matching using canonical URLs, independent publisher domains, entities, geography, time windows, and text similarity. Similarity must remain explainable and never auto-merge.
- Add richer claim-level verification and conflict tracking.
- Run repository CI and focused executor regression tests on the pull request.
- Run a small, controlled end-to-end research batch and verify evidence persistence, event association, dependency gating, retry behavior, and task completion.
- Improve scheduled workflow reliability and queue throughput separately; the event graph does not itself solve worker scheduling.

## Safety boundaries

This event-graph foundation does not mass-update or delete the existing research backlog, silently merge leads, bypass image/source access controls, or weaken authentication/RLS. The separate newsroom writer automatically publishes eligible source-attributed stories after verification; unresolved high-risk claims remain in automated research. A task is not complete merely because it was queued or attempted.
