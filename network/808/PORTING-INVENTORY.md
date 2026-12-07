# 808.news Porting Inventory

This is a code-porting checklist based on repository inspection. It is not a blanket find-and-replace list: every occurrence must be classified before changing it.

## Critical isolation points

| File / component | 423-specific coupling | Required 808 action |
|---|---|---|
| `_worker.js` | `SITE_ORIGIN = https://423.news`; hardcoded 423 Supabase URL and public anon key; host checks and organization metadata | Replace with validated runtime edition configuration and 808-only database credentials. Keep 423 values out of the 808 build. |
| `wrangler.jsonc` | Worker name `423-news`; routes for 423.news, www and Claudia subdomain | Create a separate 808 Worker config with 808.news routes only. |
| `.github/workflows/deploy-423-news-cloudflare.yml` | Deploys on pushes to `main`; uses 423 Worker config and production secrets | Create a separate 808 repository workflow, separate secrets, concurrency group and manual/staging gate. Never reuse 423 production secrets. |
| `index.html` | Title, metadata, canonical, Open Graph, Twitter, JSON-LD, brand, region copy, app title, language storage key | Create Hawaii-specific homepage and organization metadata; use a unique 808 language storage key. |
| `story-page.js` | Hardcoded 423 root, Supabase URL/key and media storage path | Bind to 808-only database and storage; ensure article IDs and media are not shared with 423. |
| `arcade-stripe.js` | CORS allowlist and fallback origin are 423.news | Decide whether Arcade is in scope. If ported, configure 808 allowlist and separate payment products/webhooks. |
| `supabase/functions/gamehub-track/index.ts` | 423 database URL and 423 CORS allowlist | Port only if the Arcade module is retained; provision 808-specific database and CORS. |
| `supabase/functions/utility-alerts/index.ts` | 423 utility-outage territory assumptions and data | Do not port unchanged. Replace with Hawaii-appropriate alert integrations and geography. |
| Language helpers (`translate.js`, `es/idioma.js`, voice and page scripts) | Local storage key `423lang` and 423-specific UI labels | Make language preference publication-neutral or use an 808-specific namespace. |
| Static pages, sitemap and robots | 423 hostnames, Tennessee copy, page taxonomy and URLs | Generate an 808-specific sitemap and page inventory; do not copy Tennessee pages or URLs. |

## Search terms to audit before porting

Run repository-wide scans for:

- `423.news`, `www.423.news`, `claudia.423.news`
- `423-news`, `423lang`, `423 area`, Tennessee, Chattanooga, Cleveland, Bradley, Polk, Ocoee, Tellico
- Existing Supabase project ref, public keys, storage bucket names and function URLs
- Cloudflare zone names, Worker names, route patterns, environment variables and workflow concurrency groups
- Stripe product/price IDs, webhook URLs, LiveKit room/agent names, push notification settings and analytics IDs

## Porting decisions

- **Core platform candidates:** article rendering, reusable layouts, accessibility helpers, search UI, sitemap generator, language switcher, editorial validation, neutral admin components.
- **Regional replacements:** homepage content, geographic taxonomy, local source registry, events, public safety, weather/emergency, ocean/surf, outdoors, travel, investigations, local schema and SEO copy.
- **Optional modules requiring separate credentials and review:** payments/ads, push, Arcade, voice/LiveKit, scanner integrations, utility alerts and any third-party data services.
- **Never port:** 423 article records, Tennessee-only story queues, production secrets, 423 analytics history, live user accounts, or the 423 production database.

## Required automated checks

1. Fail the 808 build if public HTML/JS/config contains `423.news`, the 423 Supabase project ref, 423 CORS origins, or Tennessee-specific canonical metadata, except in this migration documentation.
2. Assert all canonical, Open Graph, JSON-LD, sitemap and hreflang URLs use `https://808.news`.
3. Assert every database/API/storage endpoint belongs to the separately provisioned 808 project.
4. Assert 808 Worker routes and deployment target cannot match 423.news.
5. Test English and Spanish pages, unique language preference key, article isolation and sitemap URL counts.
6. Run link, accessibility, mobile, worker syntax and config validation before staging deploy.
