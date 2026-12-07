# 808.news Port Status

## Completed in this migration branch
- Copied 246 public application files/assets into `application/` and 69 Claudia/backend source files into `automation-source/`.
- Adapted the main shell, article runtime, edition configuration, language key, admin endpoint configuration, PWA manifest and isolated static Worker.
- Replaced the Tennessee county coverage page with Hawaii island coverage for Oahu, Maui Nui, Hawaii Island and Kauai.
- Added `HAWAII-EDITION-REGISTRY.json` with community coverage, an initial Hawaii source directory and editorial safeguards.
- Replaced Claudia's locality guard with Hawaii place recognition and Hawaii publisher/domain handling.
- Rebased forecast city coordinates on Hawaii communities and removed the hardcoded 423 Supabase project URL. Forecast video services now require the independent 808 Supabase URL.
- Replaced the Tennessee traffic dashboard page with official Hawaii road, weather, emergency and ocean-safety source links.
- Replaced the Tennessee/Appalachian outdoors page with a Hawaii outdoors portal and Hawaii state/federal resource links.
- Updated the homepage outdoors feature, local alert/merchant area choices and sports source shortcuts to Hawaii geography.
- Quarantined the copied Claudia writer behind an explicit 808 enable flag; its copied workflow uses repository secrets and sets the enable flag to false. The writer now requires an exact match between `SUPABASE_URL` and the separately configured `808_SUPABASE_PROJECT_REF`, rejects the legacy 423 project, and holds any story body under 121 words for editorial review.
- Added a standalone 121-word story-body quality-gate utility and unit tests; additionally wired the 121-word body check into the copied Claudia writer so short drafts are held for editorial review before public insertion.
- Added a read-only carryover scanner at `scripts/audit_808_port.py`.

## Latest migration work
- Replaced the copied homepage's Tennessee title/metadata and visible brand references with 808.news / Hawaii identity.
- Repointed the 808 robots sitemap directive and sitemap canonical URLs to `https://808.news`; removed Tennessee-only sitemap entries.
- Rewrote the English about and events pages and sports landing page for Hawaii coverage.
- Rewrote the Spanish homepage's canonical/SEO identity and geography; remaining Spanish copy and route parity still require editorial review.
- Updated the article loader's Spanish fallback branding to 808.news.


- Replaced the stale Claudia-specific deployment guide with an 808.news-only launch checklist that explicitly prohibits deploying this branch to 423.news.
- Verified the sitemap contains 34 unique canonical URLs, all on `https://808.news`, and every listed URL maps to a file in the 808 application tree.
- Confirmed the isolated Worker is static-only, uses the `808-news` Worker name, and exposes a health endpoint that reports backend configuration state.

## Not production-ready
- The application directory still contains many copied pages and modules that need page-by-page Hawaii adaptation. A complete carryover scan and manual review remain mandatory.
- The legacy application runtime still has some internal 423-era JavaScript namespace names. They must be confirmed to use only the 808 configuration before any live services are enabled.
- Forecast weather feeds may be publicly available, but 808 weather alerts, videos, upload storage and editorial tools are not fully connected or tested.
- Traffic, emergency, utility, maps, sports, events, classifieds, community accounts, comments, messaging, push, payments, admin publishing and other dynamic features are not yet backed by independent 808 services.
- Spanish content and route parity must be reviewed; an English page existing does not mean a complete Spanish edition exists.
- The 121-word minimum is enforced in this copied writer path, but other Claudia workflows and publishing paths still require separate integration and tests.

## Independent infrastructure required
- Separate 808 GitHub repository and deployment pipeline.
- Verified 808.news Cloudflare zone, Worker, DNS and routes.
- Independent Supabase project, database, Auth, Storage, RLS, functions and secrets.
- Independent analytics, push credentials, payment configuration and Search Console.
- Reviewed Hawaii source feeds, usage terms, attribution and republication permissions.

## Safety and deployment
- Work remains on `migration/808-network-foundation`.
- No changes were made to 423.news `main` or its production deployment.
- No 423 production database, user data, private keys, payment secrets or credentials were copied.
- The isolated Worker remains static-only. Do not deploy this branch or connect services until the remaining checks pass.
