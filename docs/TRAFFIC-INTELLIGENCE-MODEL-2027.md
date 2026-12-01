# 423.news Traffic Intelligence Model — 2027

Status: research-backed architecture proposal; not a claim that external providers are connected or credentials are configured.

## Product objective

Build a regional traffic intelligence service for 423.news that answers four questions:
1. What is happening on the road?
2. Where exactly is it happening?
3. How recent and trustworthy is the information?
4. What should a driver check next?

The public page should be useful without a map, and the map should be an interactive enhancement. Mobile-first layout: full-width story/detail views, horizontal swipe carousels for cameras and incident cards, readable one-column detail mode, and no squeezed multi-column panels.

## Existing implementation audit

- traffic.html and traffic-dashboard.js currently render a Leaflet map, area filters, incident filters, search, and a horizontal incident feed.
- tomtom.js reads a JSON snapshot from https://traffic.423.news/. It contains no browser-side TomTom credential.
- The current client expects a pre-built data object with city/hub incidents and an updated timestamp. It filters incident coordinates within a 12 km radius of eight city hubs.
- The client labels the snapshot as approximately hourly. It is not a second-by-second speed-flow product.
- The current dashboard's Refresh re-fetches the snapshot service; it does not force a TomTom upstream refresh.
- The public endpoint was not verifiable from this research environment. Therefore TomTom is an existing code integration, but current service health, upstream credential, update cadence, coverage, and data freshness remain UNVERIFIED until the worker is probed from deployment/runtime.
- Existing UI has no first-class camera gallery, road segment travel-time product, route comparisons, source-health panel, or canonical cross-provider incident reconciliation.

## Source inventory and connection status

### Tier 1 — pursue first

| Source | Useful data | Access / requirements | Status |
|---|---|---|---|
| TomTom Traffic API Orbis | Incident details, incident tiles, flow tiles, segment speed and traffic conditions | Existing account/API credential; use current Orbis v2 APIs for new work | Existing 423 proxy code; live health unverified. Add flow separately from incident feed. |
| TDOT SmartWay / Tennessee 511 | Highway incidents, construction, weather-related road conditions, CCTV camera locations/images, dynamic message signs, speed data | Public SmartWay/511 site; determine stable permitted feed endpoints or use official links/embed where allowed | Public source confirmed; machine-readable feed/camera endpoints still need discovery and permission checks. |
| Waze for Cities | Driver-reported crashes, hazards, construction, potholes, stopped vehicles, jams and unusual traffic; feed updated every 2 minutes for partners | Free partner program but requires application/approval and Partner Hub access; data is scoped to approved polygons | High-value application candidate; not connected or approved. |
| National Weather Service API | Active warnings/advisories, forecasts and observations affecting road travel | Free public API; send identifying User-Agent; respect cache/rate limits | Ready public API candidate; not currently part of traffic page adapter. |
| USGS Water Data / Real-Time Flood Impacts | Stream stage/flow and surveyed flood-impact locations near roads/bridges | Public APIs; use new api.waterdata.usgs.gov services for new work | Candidate for flood/bridge-risk overlay. Legacy WaterServices is scheduled for shutdown Feb 22, 2027. |

### Tier 2 — valuable, subject to access or cost

| Source | Useful data | Access / requirements | Status |
|---|---|---|---|
| HERE Traffic API v7 | Real-time road flow, speed, jam factor, incidents, closures and roadworks | API key and commercial terms/plan | Candidate; not connected. |
| INRIX | Incidents, congestion, safety alerts, current/predictive route times and alternatives | API credentials, account and commercial terms | Candidate; likely paid. |
| Google Routes / Maps Platform | Traffic-aware route ETA and alternative routes | Billing-enabled API key and applicable usage charges | Candidate for route ETA, not a substitute for incident evidence. |
| Mapbox Traffic | Traffic visualization/tiles and routing ecosystem | Account, token and plan/usage terms | Candidate; avoid duplicate spend if TomTom already covers flow. |
| FHWA WZDx Feed Registry | Standardized work-zone and road-restriction feeds | Public registry; each source feed has its own access rules | Registry currently lists selected jurisdictions; Tennessee feed was not confirmed in the reviewed list. Ask TDOT about publishing a WZDx feed. |

### Tier 3 — local and supporting information

| Source | Useful data | Access / requirements | Status |
|---|---|---|---|
| TDOT regional 511 X accounts | Official incident/construction notices for Chattanooga, Knoxville, statewide and other regions | Public posts; platform API access may require credentials or paid tier | Official manual-post channel confirmed. TDOT notes automatic @TN511 traffic-data tweets were suspended; don't depend on automated X ingestion. |
| City of Chattanooga ITS / Traffic Operations | Signal timing, adaptive traffic management, intersection congestion context | Data-sharing request to City ITS; no public live feed confirmed | City confirms adaptive detection installations at selected intersections; this does not establish public camera access. |
| CARTA / GTFS | Bus routes, stops and potentially real-time vehicle/service alerts | Static GTFS feed is publicly discoverable; real-time feed not verified | Supplementary mobility layer; do not label bus positions live until a GTFS-RT endpoint is verified. |
| Tennessee TDOT traffic counts / E-TRIMS | Road inventory, functional classification, historical traffic volumes | Public/state dashboards or data access; verify export/API terms | Useful for context and long-term analytics, not live incident alerts. |
| Tennessee crash statistics dashboards | Historical crashes, fatalities, work-zone/pedestrian/motorcycle safety trends | Public dashboards/downloads | Historical context only; not a live crash feed. |
| TITAN | Official law-enforcement crash and surveillance reports | Restricted to authorized law-enforcement agency members | Not a public integration; do not attempt unauthorized access. |
| Hamilton County E911 / local emergency-management public information | Road-blocking emergency events when explicitly published | Public feed/API or formal data-sharing agreement required | Existing public CAD snapshot elsewhere in 423 system may supplement; it is not complete traffic telemetry or radio dispatch. |
| Local school districts, event venues, municipalities and utilities | School-zone events, parades, sports closures, construction, water-main breaks and utility work | Public alerts or direct partner feeds | Build curated source registry and only publish verified road impacts. |

## Geographic coverage

Primary: Bradley County and Polk County; strong secondary: Hamilton County. Extend the model to the wider 423 service region and adjacent travel corridors where a source actually supplies data.

Do not use a city-center radius as a proxy for county coverage. Store road geometry, county boundaries and source polygons. Assign events to counties by spatial intersection. Keep out-of-region data out of the main 423 feed unless it affects a major route used by local drivers.

## Unified event model

Every adapter must convert its provider payload into this canonical record:

~~~json
{
  "id": "stable-provider-or-hash-id",
  "provider": "tomtom|tdot|waze|nws|usgs|city|community",
  "provider_event_id": "provider-native-id",
  "kind": "crash|congestion|closure|lane_closure|construction|hazard|weather|flood|camera|travel_time|roadwork",
  "status": "active|planned|cleared|unknown",
  "headline": "Short plain-language title",
  "description": "Provider-grounded details",
  "road": "I-75",
  "direction": "northbound",
  "from": null,
  "to": null,
  "county": "Bradley",
  "city": "Cleveland",
  "geometry": null,
  "latitude": null,
  "longitude": null,
  "severity": "info|minor|moderate|major|critical|unknown",
  "delay_seconds": null,
  "speed_mph": null,
  "free_flow_speed_mph": null,
  "confidence": 0.0,
  "observed_at": "ISO-8601",
  "provider_updated_at": "ISO-8601",
  "ingested_at": "ISO-8601",
  "expires_at": "ISO-8601",
  "source_url": "provider/source link",
  "attribution": "required provider attribution",
  "verification": "official|provider|corroborated|community_unverified"
}
~~~

Never synthesize a missing location, cause, injury, identity, direction, clearance, or delay. A no-record result is not evidence that a road is clear.

## Reconciliation, trust and freshness

- Keep every provider's raw record and provider ID for auditability.
- Deduplicate by provider ID first, then spatial/time/road similarity; retain all contributing sources.
- One incident can have multiple evidence records. Do not merge contradictory statuses without preserving the conflict.
- Official TDOT/city closure information outranks unverified community reports for closure status. Commercial probe traffic helps measure flow but does not prove cause.
- Community reports remain explicitly unverified until corroborated.
- Every card shows source and age. Expire records by source-specific TTL; do not keep old incidents active simply because a fetch failed.
- If a source fails, show its last successful update and a stale warning; do not turn failure into a clear-roads state.
- Use separate freshness classes: flow (minutes), incidents (provider-specific), planned work (hours/days), historical safety (monthly/yearly).

## Recommended 2027 operating architecture

1. Cloudflare Worker adapters keep provider credentials server-side.
2. Scheduled pulls: TomTom flow and incidents on provider-allowed intervals; TDOT source polling only where permitted; NWS alerts and USGS flood observations at suitable cadence; Waze only after Partner Hub approval.
3. Normalize to one schema and store snapshots in D1 or Supabase with source, timestamps, geometry and raw payload references.
4. Expose read-only public endpoints by region, county, route and event type.
5. Keep a separate source-health endpoint reporting last success, last error, age and coverage per adapter.
6. Front-end loads a fast summary first, then map tiles/layers, camera gallery and horizontal incident cards.
7. Claudia can summarize only published/verified records, cite source and freshness, and generate a draft traffic bulletin; automatic publication requires corroboration and policy checks.

## Public page layout

1. Header: 423 Traffic with compact source-health/freshness indicator.
2. Top strip: active major incidents, major delays, closures and cameras available.
3. Camera gallery: large live official camera stills/streams where permitted, swipe horizontally; label road, direction, location and last frame time. Never substitute stock imagery for a camera.
4. Traffic flow map: selectable flow layer (green/yellow/red based on observed speed relative to free flow), incident markers, work zones, flood/weather overlays; map is not the only content.
5. Route planner: user-entered origin/destination; traffic-aware ETA and alternatives only when a verified routing provider supports them.
6. Incident feed: full-width mobile cards, images only when they are actual event/source imagery, tap for full-screen detail.
7. Roadwork and planned closures: start/end windows and detours.
8. Weather and flood impacts: road-relevant warnings, not generic weather clutter.
9. Local travel updates: school/event/utility impacts with clear source labels.
10. Report a road issue: community intake with moderation, location permission optional, abuse controls and unverified label until confirmed.

## Build order

Phase A — prove the current TomTom worker and remove misleading live claims.
Phase B — add TomTom flow data and robust source-health/freshness reporting.
Phase C — integrate official TDOT camera/incident/work-zone information using permitted endpoints; create the camera gallery.
Phase D — add NWS and USGS flood/road-risk overlays.
Phase E — apply for Waze for Cities and add its feed only after approval.
Phase F — evaluate HERE/INRIX/Google/Mapbox against actual coverage, price, licensing and incremental value before buying another provider.
Phase G — local municipal/CARTA/event feeds and route planning.

## Acceptance criteria

- Page shows source name, last successful update and stale state for every source.
- Flow speed and incident events are separate data products.
- All event cards fit mobile width; full detail opens without horizontal page overflow.
- No fabricated camera frames, incident coordinates, route ETAs or all-clear statements.
- Map markers only appear when source geometry/coordinates exist.
- Camera gallery uses real, attributable official camera frames and gracefully reports unavailable cameras.
- Provider outages do not blank other sources.
- Waze is not presented as connected until Partner Hub approval and feed retrieval are confirmed.
- Production health check verifies TomTom Worker JSON, schema, timestamps, and at least one successful current upstream fetch.
