# Claudia update: files to commit (paths are repo-relative)

Unzip into the repo root, keeping folders, then commit to main.

Changed: report.html, story-page.js, scripts/claudia_draft_writer.py, scripts/claudia_image_library.py,
scripts/claudia_research_executor.py, their tests, and both claudia-*.yml workflows.
New: scripts/claudia_image_tools.py, scripts/test_claudia_image_tools.py.

Switches (workflow env vars):
- CLAUDIA_FACT_CHECK=1            turn the AI fact-check, rewrites and hold back on (default off)
- CLAUDIA_HOLD_SENSITIVE=1        hold crime/people stories for review (needs fact-check on)
- CLAUDIA_SOURCE_IMAGE_POLICY     credited (default) or licensed
- CLAUDIA_IMAGE_COPY=0            stop copying images into storage (default on)
- CLAUDIA_GEMINI_MODELS           comma list, strongest first, e.g. model-a,model-b

Known: test_public_render_failure_reverts_published_row_to_draft already failed on the original upload.
Needs: storage bucket claudia-source-images (auto-created if the service key may create buckets).
