# 808.news Port Status

This directory now contains a broad first-pass port of the 423.news public application and a separated copy of Claudia automation/backend source. It is not yet production-ready.

## Ported into `application/`
- 246 public application files/assets copied from the 423.news source tree, including homepage, app shell, article templates, CSS, page families, community, sports, outdoors, events, arcade/games, media assets and PWA files.
- Core runtime files adapted for 808: `index.html`, `app.js`, `story-page.js`, `edition-config.js`, `story.html`, `translate.js`, `manifest.webmanifest`, `_worker.js`, and `wrangler.jsonc`.
- 808 Supabase URL and anon key are deliberately blank in `edition-config.js`. The app will show a configuration message rather than connect to 423 services.
- The Worker is currently an isolated static-asset/health-check shell. The 423 dynamic sitemap, API routes, alert integrations and Stripe routes have not been activated.
- Admin UI has been adjusted to read its function endpoint from the 808 runtime config. The admin API is not connected yet.

## Claudia and backend source
- 69 Claudia workflow, script, LiveKit-agent, Supabase function, migration and documentation files copied under `automation-source/`.
- These are source materials for adaptation only. They are not installed in the root GitHub Actions workflow directory and will not run automatically.
- Hawaii source discovery, regional coverage rules, credentials, database schema, storage buckets, cron schedules, push topics and language publishing settings must be configured independently.
- Do not run copied Tennessee/423-specific scripts or migrations against any database until they have been reviewed and adapted.

## Not yet complete
1. Complete all-page branding, canonical URLs, metadata, navigation and Hawaii locality substitutions.
2. Audit all frontend modules for 423 Supabase endpoints, keys, CORS origins, storage URLs, Tennessee sources and hardcoded place data.
3. Provision an independent 808 Supabase project; apply reviewed schema/functions/migrations; configure RLS, storage and secrets.
4. Adapt and enable Claudia workflows for Hawaii and the 121-word minimum story-body quality gate.
5. Restore Worker dynamic routes only after independent services and sitemap are ready.
6. Verify every route, link, asset, account action, upload, notification, search, article, translation, game and admin workflow in staging.
7. Configure the independent 808 Cloudflare zone/repository/deployment and verify no 808 deployment can affect 423.news.

## Safety
- This work remains on `migration/808-network-foundation`.
- No changes have been made to 423.news `main` or its production deployment.
- No 423 production data, user accounts, unpublished stories, private keys, payment credentials or Supabase database contents were copied.
- Do not deploy this directory until the remaining checklist is complete.
