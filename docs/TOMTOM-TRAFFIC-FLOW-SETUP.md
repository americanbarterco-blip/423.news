# 423 Traffic — TomTom Flow Integration

## What is implemented

The traffic page has an opt-in live road-speed overlay and map-click road inspection.

- The browser calls only same-origin 423.news endpoints.
- The Cloudflare Worker proxies TomTom requests; the TomTom key is never sent to the browser.
- Flow Segment Data returns current speed, free-flow speed, current/free-flow travel time, confidence, and closure status for the nearest road segment.
- Raster Flow Tiles render a map-wide relative-to-free-flow overlay. The overlay is opt-in so it does not consume tile quota until a visitor enables it.
- Worker cache: 120 seconds for rounded road points and 5 minutes for flow tiles.
- Flow requests are restricted to coordinates in the 423 coverage region.

## Required Cloudflare Worker secret

Create a new TomTom key with Traffic API access, then add it to the **423.news Cloudflare Worker** as:

`TOMTOM_API_KEY`

Do not add the key to HTML, JavaScript, GitHub source, public Pages variables, or a client-side configuration. Do not reuse a restricted or invalid key.

Until the secret is configured, the flow endpoint returns a clear not-configured response and the existing incident snapshot continues to work.

## Endpoints

- `GET /api/traffic/flow?lat={latitude}&lon={longitude}`
- `GET /api/traffic/tiles/flow/{z}/{x}/{y}.png`

Upstream services:

- Flow Segment Data: `/traffic/services/4/flowSegmentData/absolute/10/json`
- Raster Flow Tiles: `/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png`

## Key setup and smoke test

After adding the secret, test:

1. `https://423.news/api/traffic/flow?lat=35.1595&lon=-84.8766`
2. Enable **Show live road speeds** on `https://423.news/traffic.html`.
3. Tap a road on the map and verify current speed, free-flow speed, speed reduction, confidence, and any closure flag.
4. Confirm the browser network requests go only to `423.news`, not directly to `api.tomtom.com`.

A successful deployment does not prove the new key is valid; the smoke test must return HTTP 200 with `ok: true`.

## Usage controls

- Flow tile layer is disabled by default.
- Tile responses are cached at the Worker edge for 5 minutes.
- Road-point lookups are rounded to three decimal places and cached for 2 minutes.
- Do not poll Flow Segment Data continuously or request tiles outside the visible map viewport.
- Keep the existing incident snapshot service separate; this feature does not replace it.

## Known boundary

The new key is not yet installed, so live speed data cannot be confirmed until the credential is created and the smoke test passes. The existing incident and NWS panels remain separate data sources.
