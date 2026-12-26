# Claudia discovery: NewsBreak source status

## Current implementation

The 423-region source that searches for `site:newsbreak.com` is a **Google News RSS query**. Google News is the discovery provider; NewsBreak is the target publisher domain being searched. It is not a direct NewsBreak feed, API, or partner integration.

The source is named accordingly in `scripts/claudia_sources.json`. Its results continue through the existing Claudia lead intake, research task queue, evidence collection, drafting, and publishing workflow.

## Why there is no direct adapter enabled

NewsBreak's public publisher documentation describes RSS/MRSS feeds that publishers submit **to NewsBreak** after publisher approval. It does not document a public inbound RSS feed or public API for retrieving NewsBreak's stories. NewsBreak also restricts parts of its site and API paths from automated crawling.

Claudia must not guess undocumented endpoints, bypass access controls, or treat a Google News query as direct NewsBreak access.

## What is required for a genuine direct connection

A direct adapter can be implemented only after one of these is supplied or made available by NewsBreak:

- An authorized NewsBreak API with documented read/search endpoints and credentials; or
- An authorized NewsBreak-provided feed/export intended for reading stories.

Once an authorized interface exists, implement it as a separate discovery adapter that writes into the **existing** `claudia_story_leads` queue. Preserve the original publisher URL and discovery-provider provenance, canonicalize URLs, and deduplicate stories found by both providers. Do not create a second newsroom or publishing pipeline.

## Verification

The existing GitHub Actions workflow tests the shared discovery parser and newsroom pipeline. A successful test run does not prove that NewsBreak direct access exists or that a particular NewsBreak-indexed story was ingested. Verify actual discovery artifacts and database intake separately.
