# 808.news — Regional Edition Migration

Status: foundation / planning branch only. This branch does not deploy to or modify the live 423.news site.

## Migration objective

Create an independent Hawaii regional publication, 808.news, using the proven 423.news publishing platform as the starting point while keeping editorial data, public URLs, deployment, SEO identity, and secrets isolated by publication.

## Non-negotiable protections

- Do not change the production `main` branch as part of this foundation work.
- Do not point 808.news at the 423.news production Worker, domain routes, sitemap, canonical URLs, or editorial database.
- Do not reuse the 423.news Supabase project or credentials for 808.news. Provision a separate project/database and separate credentials before enabling writes or scheduled publishing.
- Do not copy the 423.news article archive into 808.news. Only migrate reusable application code and neutral templates; publish Hawaii-specific reporting with independent sourcing.
- Keep all 423.news URLs, redirects, sitemap behavior, and existing SEO metadata unchanged.
- Do not deploy until 808.news domain ownership, Cloudflare zone, secrets, database, source registry, and smoke tests are verified.

## Current migration progress

The isolated migration branch now includes a Hawaii-branded English homepage, Spanish homepage metadata, 808-only robots and sitemap hostnames, and adapted about, events, sports, article-fallback and island coverage pages. This is still a migration workspace inside the 423.news repository, not the separate 808.news production repository. Remaining copied pages and runtime modules require a complete carryover and link audit before staging.

## What the repository audit found

- The repository is a static HTML/CSS/JavaScript site with a Cloudflare Worker in `_worker.js`.
- Cloudflare routing and deployment are currently configured specifically for 423.news in `wrangler.jsonc` and `.github/workflows/deploy-423-news-cloudflare.yml`.
- The Worker hardcodes `https://423.news` as its sitemap/site origin and includes the existing 423.news Supabase project URL and public anon key. These must not be inherited as 808.news production settings.
- The homepage contains 423.news-specific title, description, canonical URL, social metadata, organization structured data, navigation, branding, and language preference key.
- The existing deployment workflow runs on pushes to `main` and deploys the 423.news Worker. This migration branch must not trigger production deployment.

## Hawaii edition definition

- Publication: 808.news
- Editorial identity: Hawaii regional news
- Primary language: English
- Additional language: Spanish (publish reviewed translations; do not machine-publish unreviewed translations)
- Coverage: Oahu, Maui, Hawaii Island (Big Island), Kauai, Molokai, Lanai; Niihau only when information is publicly available and independently verifiable.
- Core desks: breaking news, local communities, government, education, business, public safety, weather and emergencies, ocean and surf, fishing and boating, outdoors and conservation, travel, events, investigations.
- Emergency information must link to authoritative agencies and preserve timestamps, locations, and update status. Never invent live conditions.

## Migration phases

1. **Isolate** — create a separate 808.news repository/deployment target, Cloudflare Worker name and zone routes, Supabase project, storage, secrets, analytics property, and Search Console property.
2. **Extract configuration** — move domain, publication name, geographic coverage, locale settings, organization schema, canonical base URL, sitemap origin, source registry, and branding into explicit edition configuration rather than scattered literals.
3. **Port reusable application** — migrate neutral site shell, article rendering, accessible components, editorial tooling, sitemap generation, validation and CI. Exclude 423-only content, article records, credentials, and production routing.
4. **Regionalize** — implement Hawaii homepage, island landing pages, source directory, local taxonomy, weather/emergency links, ocean/outdoors desk, and editorial prompts.
5. **Validate** — test canonical URLs, robots, sitemap host and URL count, hreflang pairs, JSON-LD, article isolation, source attribution, Spanish review state, accessibility, mobile layout, and all internal links.
6. **Launch separately** — configure DNS and Cloudflare only after the 808.news zone is verified; deploy from the 808 repository; submit its sitemap independently.

## Initial authoritative source registry

Use sources for discovery and verification, link to the original reporting, and respect each publisher's terms. Do not republish full articles.

- Hawaii Emergency Management Agency — https://dod.hawaii.gov/hiema/
- National Weather Service Honolulu — https://www.weather.gov/hfo
- Hawaii State Government — https://portal.ehawaii.gov/
- Hawaii Public Radio — https://www.hawaiipublicradio.org/
- Honolulu Civil Beat — https://www.civilbeat.org/
- Hawaii News Now — https://www.hawaiinewsnow.com/
- Star-Advertiser — https://www.staradvertiser.com/
- Maui Now — https://mauinow.com/
- Big Island Now — https://bigislandnow.com/
- The Garden Island — https://www.thegardenisland.com/
- Molokai Dispatch — https://www.themolokaidispatch.com/

This list is a starter registry, not an assertion that every item provides a feed or grants republication rights. Confirm licensing, RSS/API availability, and source reliability before integration.

## Exit criteria

808.news is not launch-ready until it has its own repository and isolated production resources, a complete Hawaii editorial configuration, passing automated SEO and routing tests, and a successful staging deployment that cannot affect 423.news.
