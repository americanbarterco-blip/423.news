# 423 Traffic Intelligence — Claudia Green integration

## Product goal

423 Traffic is the driver-facing road intelligence product. It is separate from 423 Transportation. Claudia Green is the research and reasoning layer: she compares available source observations, keeps provenance and freshness, identifies duplicate reports, and prepares evidence-backed incident summaries. She is not a dispatcher or emergency service.

## Connections built or prepared

| Connection | Use | Current boundary |
|---|---|---|
| TomTom Traffic Incidents | Crash, jam, closure, road works, hazards | Existing snapshot service; approximately hourly freshness, not second-by-second |
| TomTom Flow Segment Data | Current vs free-flow speed, travel time, confidence, closure flag | Secure Worker proxy prepared; requires authorized `TOMTOM_API_KEY` |
| TomTom Flow Raster Tiles | Map-wide relative speed layer | Secure Worker proxy prepared; opt-in and cached; requires authorized key |
| National Weather Service | Official active travel-relevant weather alerts | Connected through `/api/traffic/weather` |
| Hamilton County public CAD | Sanitized active public dispatch snapshot | Connected through `/api/hamilton-cad`; limited records only |
| TDOT SmartWay | Official cameras, incidents, work zones, signs | Official source link and Claudia discovery registry; no approved machine-readable feed assumed |
| Tennessee 511 | Official statewide road and route information | Official source link and Claudia discovery registry; no direct API assumed |
| Claudia newsroom RSS/web discovery | Regional publishers and Google News crash/closure searches | Existing scheduled discovery workflow, every 15 minutes |
| Reddit public/OAuth search | Community leads about incidents and road conditions | Existing optional discovery; always unverified until corroborated |
| YouTube Data API | Local video/news leads | Existing optional discovery; requires `YOUTUBE_API_KEY` |
| X recent search | Local crash, closure, highway and hazard posts | Optional code path added; requires `X_BEARER_TOKEN` and eligible X API access |
| 423.news published road alerts | Editor/community road alerts | Read-only connection used by Claudia |
| Citizen traffic reports | Resident-submitted first-hand observations | Traffic page links to the existing 423.news community submission workflow; reports are leads, not confirmed incidents |

## Claudia's new multi-source tool

The LiveKit agent exposes `get_423_traffic_intelligence(area)`. It reads the current TomTom incident snapshot, Hamilton public CAD, NWS travel alerts, and published 423 road alerts in one request. It returns source-specific timestamps, availability, counts, and limitations. It does not publish or modify records.

The public Traffic Center now includes a sanitized Hamilton CAD panel, a citizen-report entry point, and a direct path to Claudia's Live Wire. The CAD display intentionally omits street-level addresses, caller details, incident IDs, and medical narratives.

## Incident lifecycle and editorial labels

- **Unverified:** single citizen, social, scanner, or media lead without adequate confirmation.
- **Developing:** credible lead with partial corroboration; material details may change.
- **Confirmed:** specific incident detail supported by an authoritative agency/source or genuinely independent corroboration.
- **Cleared:** responsible agency or authoritative road source confirms the obstruction/incident is cleared.
- **Stale:** source timestamp is outside the freshness window; do not present it as current.

Do not count syndicated copies of the same wire story as independent corroboration. CAD, scanner-derived information, social posts, and citizen reports are different source classes and must be labeled accurately. Never infer injury, cause, fault, identity, or final outcome from dispatch codes. Breaking public-safety reports require human editorial review before publication. Immediate danger: tell the user to call 911.

## Credentials to add later

Store credentials only in the relevant provider secret store:

- Cloudflare Worker secret on the 423.news Worker: `TOMTOM_API_KEY`
- GitHub Actions repository secret for Claudia discovery: `X_BEARER_TOKEN`
- Existing optional GitHub Actions secret: `YOUTUBE_API_KEY`
- Existing optional GitHub Actions secrets: `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`
- Existing Claudia workflow secrets: Supabase service role, AI provider, and search-provider keys already used by the newsroom workflow.

Do not commit credentials, send them to the browser, or paste them into chat. X API access tier/endpoint entitlement must be checked with the key owner; code being present does not mean the API is authorized.

## Verification sequence after credentials

1. Run Claudia public-source discovery and confirm the X provider returns leads or a clearly reported provider status.
2. Confirm the scheduled workflow queues leads without duplicates.
3. Test the TomTom Flow endpoint for HTTP 200 and `ok: true`.
4. Enable the map overlay and inspect multiple known road segments.
5. Confirm all cards show source and retrieval times, and that unavailable/stale sources do not produce a false "clear roads" message.
6. Verify the LiveKit deployment succeeded before claiming the new tool is active in Claudia's voice session.

## Not connected / not assumed

- Waze for Cities requires partner access; no public feed is assumed.
- TDOT SmartWay is not treated as a public API merely because the web viewer is accessible.
- No other county's CAD or scanner feed is treated as live unless the source and reuse permission are independently verified.
- Google Maps, Apple Maps, INRIX, HERE, and other commercial feeds are not silently substituted or scraped.
- The separate 423 Transportation vertical remains out of the driver traffic map.
