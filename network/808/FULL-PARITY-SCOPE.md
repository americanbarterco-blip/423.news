# 808.news Full 423.news Functional + Interface Duplication Plan

Status: migration specification; not a production deployment.

## User-approved outcome
808.news is to reproduce the complete functional product and interface of 423.news, not merely a homepage mockup. Preserve the working UX, page families, components, responsive behavior, tools, admin experience, editorial workflows, and Claudia capabilities wherever they are reusable. Replace all publication identity, regional data, source registries, language routing, SEO origins, and infrastructure configuration for Hawaii.

## What “duplicate” includes

### Public site and interface
- Full homepage shell, header, brand area, search, navigation, ticker/urgent indicators, responsive layouts, story cards, rails, side panels, footer, and mobile behavior.
- All page templates and routes: story/article, categories, coverage areas, about/contact/policies, events, community, sports, schools, outdoors, traffic, utility/alert pages, weather-related pages, directories, and other existing public pages.
- Search, filters, hash/deep-link routing, pagination or feed loading, article media, related stories, share controls, and accessibility states.
- English and Spanish experience, language selector, translated page templates, hreflang/canonical metadata, and translation review/publishing workflow.
- PWA manifest, icons, installability, offline fallback, service worker, push-notification UX, and mobile touch behavior.
- Arcade hub and all games, including chess and its masterclass, plus game launch/session/analytics interfaces, subject to rebranding and separate data services.
- Any other public tools/widgets and standalone pages present in the source tree: preserve them in an itemized inventory rather than silently dropping them.

### Accounts, community, and interactive features
- Authentication and account/profile flows, user posts, comments, photos/videos, community reporting, events, classifieds, and any realtime subscriptions present in the application.
- GPS/location-enabled community reports and map links, with clear permission prompts and Hawaii-specific map defaults.
- Sports, score/headline sync interfaces where applicable; replace Tennessee leagues/data providers with Hawaii-appropriate sources or mark a feature unavailable until a valid source is configured.
- Push subscriptions and notification preferences, with independent 808 credentials and topics.

### Editorial and Claudia platform
- Complete newsroom/admin interface, login/session handling, tables and editing tools, media staging, story intake, research, draft creation, approval/publishing, archive, translation administration, source attribution, corrections, and audit/health dashboards.
- Claudia discovery/research/draft/publishing workflows, memory/workspace tables, task claiming, media review/staging, quality gates, Spanish translation, monitoring, diagnostics, and scheduled Actions workflows.
- Preserve editorial safeguards: no invented facts or sources; distinguish confirmed/developing/unverified; source links; corrections; privacy/safety; human review gates where configured.
- Enforce the current Claudia story quality rule on 808: published story body must contain at least 121 words (excluding headline, metadata, and source list), unless an explicitly documented short-form exception is approved. Keep this configurable and covered by tests.

### Business and monetization features
- Ads and ad-network administration, merchant/deal/perks features, QR/merchant portal if retained, and any payment integrations. Port code and UI only after independent 808 merchant, billing, legal, and security configuration exists. Never reuse 423 merchant accounts, payment keys, or customer data.
- Arcade monetization and Stripe integrations are optional until separate 808 Stripe products, webhook secrets, and CORS allowlists are provisioned.

## Source tree audit — known core modules
- `index.html`, `app.js`, `site.css`, `site-layout.css`, `theme.css`: homepage shell, SPA/feed experience, shared styles and responsive layout.
- `story.html`, `story-page.js`: article template and dynamic story rendering.
- `category.html`, `areas.html`, `about.html`, `welcome.html`, `404.html`: public page templates and navigation.
- `admin.html`, `admin-function-index.ts`, `supabase/functions/admin/index.ts`: newsroom administration and server-side admin API.
- `_worker.js`, `wrangler.jsonc`: edge routing, dynamic sitemap, canonical origin, server endpoints, and deployment configuration.
- `sw.js`, `manifest.webmanifest`, icon assets, `offline.html`: PWA/install/offline support.
- `.github/workflows/claudia-*.yml`, `CLAUDIA-AUTONOMY.md`, `supabase/functions/claudia-workspace/index.ts`, `supabase/migrations/*claudia*`: Claudia workflows and supporting database schema.
- `translate.js`, `translation-admin.html`, `supabase/functions/spanish-auto-translate/index.ts`, translation migrations: bilingual publishing.
- `arcade/`, `arcade-*.js`, game assets and `supabase/functions/gamehub-track/index.ts`: arcade hub, games, sessions and tracking.
- `ads.js`, `ad-network-admin.html`, `arcade-stripe.js`, relevant Supabase functions/migrations: monetization modules.
- `traffic.html`, `traffic-dashboard.js`, `tomtom.js`, `utility-watch*.js/html`, `checkpoints.html`: traffic, map, checkpoint and utility tools.
- `sports.html`, score/headline sync scripts and sports-related pages: sports modules.
- `OUTDOORS-EXPANSION.md` and outdoors pages/tools: regional outdoors coverage; adapt to Hawaii, do not carry Tennessee location data.

## Required regional adaptation for 808
- Publication identity: 808 News / 808.news; tagline “Hawaii. Local News. Island Life.”
- Geography: Oahu, Maui, Hawaii Island, Kauai, Molokai, Lanai; Niihau only when independently verifiable and appropriate for public reporting.
- Hawaii coverage desks: breaking/local, government, education, business, public safety, weather/emergency, ocean/surf, fishing/boating, outdoors/conservation, travel, events, investigations, community, sports, and schools.
- English + Spanish from initial release.
- Replace all Tennessee/423-specific names, coordinates, counties, agencies, sports teams, source feeds, alerts, deals, maps, copy, structured data, social metadata, canonical URLs, robots/sitemaps, and language storage keys with 808 equivalents.
- Do not seed fake accounts, fake users, fake comments, fake news, or fabricated live data. Use clearly labeled design fixtures only in local/staging preview.

## Isolation requirements (non-negotiable)
- Keep this work on `migration/808-network-foundation` until the independent 808 repository and infrastructure are ready.
- Never deploy the 808 branch through the 423 production workflow or change 423 `main`.
- Create independent 808 repository, Cloudflare zone/Worker/routes, Supabase project/database/storage, secrets, service-role keys, push credentials, analytics, Stripe products/webhooks (if used), and Search Console property.
- Never copy 423 private data, user profiles, auth accounts, posts, comments, unpublished drafts, tokens, service-role credentials, payment/customer data, or production storage.
- Public browser anon keys are still project-specific and must be replaced with the 808 project's own anon key.
- Use environment variables/configuration for domain, Supabase URL/key, media buckets, allowed origins, locale keys, and publication ID. Do not hardcode 423 origins into 808.
- Keep a feature disabled with a clear setup note rather than connecting it to 423 infrastructure.

## Build and verification gates
1. Complete recursive source inventory and dependency map; classify each file as reusable, region-specific, credentials/infrastructure, data-only, or optional.
2. Port shared UI/assets and page templates into the 808 application, preserving behavior and mobile layout.
3. Port frontend modules with an 808 runtime configuration; separately provision and migrate schema/functions into a new 808 Supabase project.
4. Port Claudia workflows only after all endpoints, database tables, scheduled jobs, secrets, source lists, and editorial rules are configured for 808.
5. Adapt all regional modules and replace source integrations with verified Hawaii sources.
6. Run static checks for 423-domain/key references, route/link checks, JavaScript syntax checks, schema/function checks, accessibility/mobile checks, SEO/canonical/sitemap checks, and story-quality tests.
7. Test sign-up, session persistence, posting, comments, uploads, article rendering, search, translation, notifications, admin workflows, Claudia intake/research/drafts, and all games in staging.
8. Verify independent infrastructure and Search Console before DNS or production deployment.

## Acceptance criteria
- 808 has the same feature breadth and familiar interaction patterns as 423, with Hawaii-specific editorial content and identity.
- Every copied feature is either functional against 808 services or clearly identified as awaiting its own integration; no dead buttons or deceptive demo states.
- No 423 production origin, project key, database, storage, user data, payment account, or deployment target is used by 808.
- 423.news production remains unchanged.
- A complete page/feature parity checklist and test report are committed before launch.
