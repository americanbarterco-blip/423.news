# Claudia Green — autonomous discovery and publishing

Claudia's scheduled newsroom workflow runs every 15 minutes. It discovers public RSS/web leads, stores them in the private Supabase lead queue, gathers publisher-page evidence, then drafts, fact-checks, and automatically publishes eligible reports to `news_posts`.

## Publishing behavior

- Qualifying, evidence-backed reports publish automatically; the writer appends source links from retrieved evidence.
- Coverage is topic-neutral. Crime, emergencies, crashes, courts, politics, schools, sports, weather, outdoors, business, and community stories are not blanket exclusions.
- The factual gate evaluates claims, not topics. Material unsupported or conflicting claims are not published.
- An individual lead that lacks readable evidence, independent corroboration when required, or a passing factual check is flagged in its own lead record (`status=dismissed`, `CLAUDIA_AUTO_FLAGGED` note). The lead is retained for audit; it is not repeatedly retried.
- Flagging one item never pauses the run or blocks other eligible stories. Temporary AI/database/provider errors are logged separately and do not get mislabeled as rumors.
- Successfully published leads are marked `drafted` so they leave the automatic selection queue. A slug/idempotency guard prevents duplicate posts.

## Required GitHub Actions secrets

- `SUPABASE_SERVICE_ROLE_KEY`
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`
- `SERPER_API_KEY` (optional; enables deep search for alternate publisher/official feature images)

The workflow sets the 423.news Supabase URL and the configured Cloudflare Workers AI model. If required credentials are missing, publishing safely skips; no paid-provider fallback is attempted.

## Workflow

`.github/workflows/claudia-story-discovery.yml` runs discovery and publishing every 15 minutes and can also be started manually. It includes unit tests on relevant pull requests and pushes.

The source registry also includes dedicated Google News RSS searches for FOX Chattanooga and NewsChannel 9 local crashes, rollovers, collisions, traffic, road closures, fires, and emergencies across Chattanooga, Hamilton, Cleveland, Bradley, and Polk coverage.

**Universal story-image workflow (applies to every automatically published story, regardless of section or topic):**
1. Use a valid image enclosure/thumbnail already supplied by RSS/Atom.
2. If absent, fetch that story's own publisher page and inspect Open Graph/Twitter metadata, JSON-LD `NewsArticle` image fields, canonical `image_src` links, lazy-loaded image attributes, and responsive `srcset` candidates. Prefer the highest-resolution declared original. This per-story lookup runs during publishing even when the discovery run's optional 30-page enrichment budget has been exhausted.
3. If the original page has no declared image, use the configured Serper web search (`SERPER_API_KEY`) to deep-search the story headline and Tennessee/local context. Search results are only candidate pages: Claudia fetches each matching page and accepts only an image explicitly declared by that page, rather than treating a search thumbnail as proof.
4. Validate each candidate by requesting the image itself, following redirects, requiring HTTPS and an image content type, and checking raster-image bytes. Reject Google News article tokens, HTML pages, SVG, error pages, and expired links; never store them as `image_url`.
5. If no valid publisher/official image remains, select and validate a category-matched image from Claudia's complete checked-in editorial image library and attach it as `news_posts.image_url`.
6. If neither source is available, publish without an image. Never store raw IDs, RSS tokens, article URLs, or unverified URLs in `image_url`; never fabricate an image URL or present library artwork as documentary photography.

Third-party images remain hosted at their original source URL and receive source/credit attribution; 423.news does not copy or claim ownership of publisher media. The extraction stage returns the actual image-file URL (not HTML markup or a search-result token), and the writer validates the returned image bytes before assigning it to `news_posts.image_url`. Claudia's library artwork receives the explicit illustrative-image caption. The discovery workflow continues as one 15-minute discovery, intake, research, draft, and publish pipeline.

**Missing-image retry and Live Wire display:**
- A publisher image is attempted in this order: approved media, the original publisher article's declared image metadata, the publisher-supplied RSS/Atom image, then a subject-matched 423.news illustration.
- Publisher image URLs are validated as directly loadable raster images before they are saved. Publisher images remain credited and linked to their source; owned illustrations are visibly labeled as illustrative artwork.
- If a story publishes without a usable image, its lead remains in researching rather than being marked drafted. The next scheduled run retries image acquisition.
- A published autonomous story with an empty image_url is also picked up by a bounded backfill scan (one writer batch per run). Image repair preserves the already-published headline and article body; it does not rewrite the story.
- A failed public render check clears the broken image and leaves the lead eligible for a later retry. A successful image moves the lead to drafted.
- Live Wire displays the original image when a validated image_url exists, shows the available photo credit, and otherwise uses its own topic-matched SVG illustration from assets/live-wire/. These illustrations are labeled “Illustrative” and are never presented as event photographs.


## Geographic ranking, deduplication and Live Wire integration

- Rank county-connected leads with Bradley and Polk tied for first, then Hamilton as a strong second, followed by Rhea and Grundy. Wider 423-area and outside-area items remain eligible at lower priority; the publisher's location alone never establishes local relevance.
- Before drafting, compare normalized titles against recent published stories and higher-ranked leads. Exact and near-identical headlines are retained in the lead audit trail but are not published again.
- Sensitive or urgent public-safety material uses a stricter gate even during onboarding: at least two distinct source domains and a 0.95 factual-confidence score, with unsupported or conflicting claims held out of publication. A domain count is not, by itself, proof of independent ownership or corroboration.
- The public Claudia Live Wire combines published news_reports with eligible published news_posts. Automatically published posts are labeled as verified; other published posts are not automatically upgraded to verified. The wire describes these items as reports, not as live CAD incidents.


## Autonomous news-hub publishing policy

Claudia is a news hub. Ingested leads are not discarded because they are single-source, developing, sensitive, outside the core counties, duplicated in headline, or not yet independently corroborated. County priority changes processing order only; it does not decide whether an item may be published.

- Process every new or researching lead in priority order, without a fixed per-section or per-run editorial quota.
- Publish a source-attributed developing brief even when evidence excerpts or the AI writing service are temporarily unavailable. Use the incoming headline, supplied summary and original source link; never fill gaps with invented details.
- Use AI drafting and fact-checking to improve presentation and provide a transparent status, not as a publication veto.
- A failed or unavailable fact check means publish as developing/source-attributed, not dismiss or suppress.
- Sensitivity flags call for clear labeling and editorial attention. They do not suppress coverage or automatically exclude any topic.
- Keep per-lead idempotency so scheduled runs do not republish the same lead repeatedly. Do not discard a distinct incoming lead merely because its headline resembles another item.
- The public wire includes all published stories and does not convert an automatic publication into a verified incident. A story's status is explicit in its visible editorial note.
- Continue learning from feedback and corrections; lessons improve writing and presentation, not topic bans or blanket publication blocks.
