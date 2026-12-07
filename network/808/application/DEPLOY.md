# 808.news deployment — independent launch checklist

This document describes the **808.news regional publication**, not the legacy Claudia demo deployment notes that previously occupied this file.

## Current state

- The Hawaii edition is being developed under `network/808/` on the `migration/808-network-foundation` branch.
- Its Cloudflare Worker configuration is named `808-news` and only declares routes for `808.news` and `www.808.news`.
- The Worker currently serves static assets and a health endpoint. It does not connect to a production database.
- The edition's Supabase URL and browser key are intentionally blank in `edition-config.js`.
- There is no 808-specific GitHub Actions deployment workflow in this repository.
- This branch is inside the 423.news repository for migration review. It is **not** a separate 808.news repository or a live deployment.

## Required before any production deployment

1. Create a separate GitHub repository for 808.news and copy only the reviewed `network/808/application/` site root and the approved, Hawaii-adapted automation sources.
2. Provision and verify the 808.news Cloudflare zone, DNS, Worker, and custom-domain routes. Do not reuse 423.news production zone credentials or Worker routes.
3. Provision a new Supabase project for 808.news. Apply reviewed schema migrations, configure Auth, Storage, RLS, Edge Functions, and Realtime, and verify that no 423.news project URL or key is present.
4. Set the 808-only `SUPABASE_URL`, public anon key, and server-side service credentials in the new repository's secret store. Never commit service-role keys.
5. Add a deployment workflow in the new repository that builds and validates the 808 site, then deploys only the `808-news` Worker. Use a separate Cloudflare API token scoped to the 808 zone and Worker.
6. Configure separate analytics, Search Console, IndexNow, push, payments, and other optional third-party services only when their 808-specific credentials and privacy/legal settings are ready.
7. Run the carryover audit, route/link checks, Worker syntax validation, SEO checks, English/Spanish review, and staging smoke tests before enabling production DNS.

## Minimum launch tests

- `/`, `/es/`, `/news`, `/events`, `/traffic`, `/areas`, all island pages, and story templates resolve without 404s.
- `/health` returns edition `808` and reports the backend as unconfigured until the independent project is connected.
- Canonical, Open Graph, JSON-LD, hreflang, robots, and sitemap URLs use only `https://808.news`.
- No public 808 asset contains the 423 Supabase project ref, production keys, 423 hostnames, or Tennessee-only editorial geography.
- A story inserted into the 808 database cannot be read from 423.news, and vice versa.
- Spanish routes contain reviewed Spanish content and correctly paired English alternates; do not mark unfinished translations as complete.
- Emergency and traffic pages identify authoritative sources and do not imply live data unless an integration is actually connected and tested.

## Safety

**Do not deploy this migration branch to 423.news. Do not point 808.news at the 423.news database, Worker, secrets, analytics, or article archive.** The branch must remain isolated until a separate 808 repository and production resources exist.
