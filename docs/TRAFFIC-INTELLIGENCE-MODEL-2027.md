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
| National Weather Service API | Active warnings/advisories affecting road travel | Free public API; Worker sends an identifying User-Agent and caches results briefly | Implemented on the traffic development branch as `/api/traffic/weather`; production connection awaits merge/deploy and live verification. |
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


## Public transportation routes, service areas and rider access

Transit is a first-class layer of the 423 Traffic product, not an afterthought. It must distinguish scheduled fixed routes, deviated fixed routes, on-demand microtransit, curb-to-curb demand response, ADA paratransit, shuttles, and real-time vehicle tracking. Never draw a demand-response service as a fixed route.

### Confirmed regional operators and services

| Operator / service | Geography and service type | Route / access information | Integration status |
|---|---|---|---|
| SETHRA Rural Public Transit | Bledsoe, Bradley, Grundy, Marion, McMinn, Meigs, Polk, Rhea and Sequatchie; curb-to-curb demand response, generally open to the public | County-office booking; no fixed routes in the general rural program. In-county notice requested 24 hours ahead and out-of-county 72 hours. Operating weekdays 6 AM–6 PM. | Official county contact and service details confirmed; no live vehicle feed or public route geometry confirmed. |
| SETHRA McMinn deviated fixed routes | Athens and Etowah | Orange route: Athens, weekdays 7 AM–5 PM. Blue route: Etowah, weekdays 9 AM–2 PM. Routes may deviate up to 3/4 mile; $1 per stop. Confirm current day/availability with SETHRA before travel. | Route service confirmed; exact current stop geometry / GTFS not verified. |
| CUATS (Cleveland Urban Area Transit System) | Cleveland urban area; five fixed routes plus demand response / ADA paratransit | Blue, Red, Gold, Green and Orange. Transfer at 165 Edwards St. depot; Green/Orange/Gold connect at Bradley Square Mall; Blue/Red connect at Walmart on Treasure Drive. Weekdays, bus hours 6 AM–7 PM; check holidays. | Route names, transfer points and rider access confirmed. Passio GO is the official live bus location app; verify whether an approved feed/API can be licensed or shared before embedding vehicle locations. |
| CARTA fixed routes | Chattanooga and Hamilton County | Current published route list: 1 Alton Park; 4 Eastgate/Hamilton Place; 9 East Lake; 10 Avondale/Glenwood; 13 Rossville; 14 Mocs Express; 16 Northgate; 21 Golden Gateway; 25 Enterprise South/Amnicola Highway. | Official current GTFS static feed is published by CARTA. |
| CARTA free shuttles | Downtown, North Shore and St. Elmo / Incline areas | 2 North Shore Shuttle; 15 St. Elmo/Incline Shuttle; 33 Downtown Shuttle. | Include as a distinct shuttle mode, not mixed indistinguishably with regular bus routes. |
| CARTA GO | Chattanooga designated microtransit zone | On-demand zone service; show the service zone and official booking link, not invented fixed lines. | Official service listed; live dispatch/API integration not verified. |
| CARTA Care-a-Van | Eligible riders in CARTA service area | ADA complementary paratransit. Present eligibility, application and booking information; never expose rider trip details. | Public rider access information; private trip data not available. |
| Incline Railway | Lookout Mountain / Chattanooga | Passenger transportation and tourism connection; show official service/access separately from public bus routes. | CARTA developer page lists a separate GTFS feed, but the feed's published service dates are old; verify current timetable before presenting it as active schedule data. |

### Verified SETHRA booking access (site must display current numbers)

SETHRA's current How to Ride page says that from November 9, 2026, riders should call or text their county office to request, change or cancel rides. The former centralized number 423-549-0305 is no longer active for this purpose. Medical rides should be scheduled through the rider's insurance company.

| County / office | Current published number |
|---|---|
| Bledsoe | 423-447-2444 |
| Bradley | 423-478-3053 |
| Cleveland CUATS | 423-478-1396 (calls only; no text) |
| Grundy | 931-592-8260 |
| Marion | 423-942-5946 |
| McMinn | 423-745-8095 |
| Meigs | 423-334-3305 |
| Polk | 423-338-2335 |
| Rhea | 423-775-4010 |
| Sequatchie | 423-949-2191 |

The general SETHRA office number is 423-949-2191. Always link riders to the official How to Ride page because phone numbers, service areas, hours, fares and policies can change. Do not rely on old third-party directories that still list the discontinued centralized number.

### CARTA and CUATS rider access

- CARTA routes and schedules: https://www.gocarta.org/routes-schedules/
- CARTA Bus Tracker: https://www.gocarta.org/bus-tracker/ . It provides estimated arrivals and a vehicle-location map for supported routes. CARTA warns that vehicles that stop transmitting may disappear from the tracker even if still in service.
- CARTA developer center / static GTFS: https://www.gocarta.org/about/developers-center/ . Current feed URL: https://raw.githubusercontent.com/gocarta/gtfs/refs/heads/master/gtfs_current.zip . Parse agency, routes, trips, stops, stop_times, calendar and shapes; validate feed_info service dates before publishing.
- CUATS route information and Passio GO: https://www.sethratransit.org/cuats-routes . The agency identifies Passio GO as the live vehicle-location app. Use an approved provider feed/API or official outbound link; do not scrape private endpoints.
- SETHRA general How to Ride and county contacts: https://www.sethratransit.org/how-to-ride
- SETHRA McMinn route details: https://www.sethratransit.org/routes

### Other Tennessee and adjacent regional transit discovery

Maintain an operator registry using TDOT's public transit provider directory and the Tennessee Public Transportation Association directory. For adjacent travel and connections, investigate Bristol Tennessee Transit, Johnson City Transit, Kingsport Area Transit Service, Knoxville Area Transit, Knoxville CAC Transit, ETHRA/Lakeway Transit, Oak Ridge Transit, NET Trans, and other providers only where a real 423-area trip connection exists. Do not clutter the core 423 map with distant systems that do not serve local riders or connect to a local corridor.

For every operator, collect and validate:
- GTFS static feed (routes, stops, trips, calendars, stop times, shapes and service dates).
- GTFS-Realtime vehicle positions, trip updates and service alerts, if officially published.
- On-demand zones, eligibility, booking links, telephone/text contacts and service hours.
- Accessibility: wheelchair/lift access, ADA paratransit eligibility, accessible stop information and rider assistance.
- Transfer points between agencies, including intercounty connections and park-and-ride facilities.
- Fare and payment options, reduced-fare programs and whether cash is accepted.
- Disruption notices, detours, holiday schedules and planned service changes.

### Transit data model

Store a separate transit layer with:
- agency_id, agency_name, service_mode, official_url, booking_url, customer_phone, accessibility_contact;
- route_id, route_short_name, route_long_name, route_color, route_type, route_geometry;
- stop_id, stop_name, stop_code, stop_latitude, stop_longitude, wheelchair_boarding;
- trip_id, service_id, direction_id, shape_id, stop_sequence, arrival_time, departure_time;
- service_start_date, service_end_date, calendar_exceptions, feed_fetched_at;
- vehicle_id and vehicle_position_timestamp only when a legitimate GTFS-RT feed is confirmed;
- service_alert_id, affected_route_ids, affected_stop_ids, alert_start, alert_end, alert_cause, alert_effect, alert_url;
- booking_method, advance_notice, operating_days, service_hours, eligibility and fare information for demand-response services.

### Transit page and map experience

Add a dedicated "Transit & Public Transportation" area inside 423 Traffic:
1. Mode selector: Bus, Rural rides, Shuttle, Microtransit, Paratransit, Rail / Incline.
2. Route browser with horizontally swipeable route cards and a full-width route detail view.
3. Interactive route map with stop markers, transfer hubs and service-area polygons.
4. "Find a ride" access cards with call/text/book links, eligibility, advance-notice and hours.
5. Nearby stops only after the rider grants location permission; otherwise allow address / town search.
6. Timetable and next-departure displays from valid GTFS schedules, with service-day and timezone handling.
7. Live vehicle positions only from confirmed GTFS-Realtime or authorized agency feeds; show last-received timestamp and stale status.
8. Disruptions and detours integrated into the traffic incident feed, but visibly labeled as transit alerts.
9. Accessibility filters for wheelchair access and paratransit information.
10. Transfer guidance across CARTA, CUATS and SETHRA services, clearly marking where a connection requires a separately booked demand-response ride.

### Transit safety and accuracy rules

- Static GTFS schedules are timetables, not live vehicle locations.
- A route shape is not proof that a bus is currently operating.
- Demand-response service has no guaranteed public route line or real-time public vehicle position.
- Do not promise a same-day ride, seat, pickup time, fare or eligibility; direct riders to the operator.
- Show the source and last feed validation date. Hide expired or invalid service calendars and mark them "schedule needs confirmation."
- Do not publish individual passenger bookings, names, destinations or identifiable vehicle assignments.
- Use official route geometry when available. If only a PDF map is published, show it as an official map link/image until its geometry is accurately digitized and checked.
- Keep transit data independent from road-traffic data, then overlay service disruptions and road incidents where they materially affect riders.

### Transit build sequence

1. Import and validate CARTA current GTFS static feed; add route shapes, stops, timetables and route details.
2. Add CUATS five route corridors and transfer hubs from official maps; link Passio GO for live tracking until an approved feed/API is secured.
3. Add SETHRA county-wide demand-response service-area polygons and county call/text access; do not draw fictional fixed routes.
4. Add SETHRA McMinn Orange (Athens) and Blue (Etowah) deviated routes after obtaining exact route/stop geometry from the agency.
5. Add CARTA GO, Care-a-Van and CUATS demand-response booking/access information and eligibility.
6. Add verified GTFS-Realtime and service-alert feeds where agencies publish or authorize them.
7. Add cross-agency trip planning only after stop, timetable, transfer and booking constraints are validated.

## Transit research references

- Tennessee TDOT public transit providers: https://www.tn.gov/tdot/passenger-transportation-rail-freight/public-transportation-section/public-transit-services.html
- SETHRA current How to Ride and county phone/text contacts: https://www.sethratransit.org/how-to-ride
- SETHRA McMinn deviated routes: https://www.sethratransit.org/routes
- CUATS routes, Passio GO and demand-response access: https://www.sethratransit.org/cuats-routes
- CUATS hours and transfer hubs: https://www.sethratransit.org/about-cuats
- CARTA routes and schedules: https://www.gocarta.org/routes-schedules/
- CARTA bus tracker: https://www.gocarta.org/bus-tracker/
- CARTA developer GTFS: https://www.gocarta.org/about/developers-center/


# Product architecture decision — separate 423 Transportation vertical

This section supersedes the earlier proposal to place the full transit experience inside 423 Traffic. Public transportation and commercial transportation services are a separate product vertical so they can have their own audience, provider relationships, monetization, analytics and operating roadmap.

## Product separation

### 423 Traffic
A driver-focused traffic intelligence product:
- TomTom traffic flow and incidents;
- TDOT cameras, closures, roadworks and highway conditions;
- crashes, congestion, hazards and travel-time information;
- weather and flood-related road impacts;
- route planning for drivers where supported by a verified routing provider.

Traffic remains a distinct product with its own sources, source-health monitoring, alerts and advertising inventory.

### 423 Transportation
A separate transportation directory and service marketplace:
- public bus and shuttle information (CARTA, CUATS and other verified operators);
- rural and demand-response transportation (including SETHRA);
- taxis, private cars, airport transfers and local ride providers;
- wheelchair-accessible transportation and ADA-related rider information;
- non-emergency medical transportation providers;
- charter buses, group transport, tours and event shuttles;
- on-demand/microtransit services;
- other legitimate local passenger transportation providers.

Public agency route, timetable, eligibility and rider-access information should remain clearly identified as public information. Commercial providers may purchase enhanced business visibility and lead-generation services. Never imply a public agency endorses a paid listing.

## Cross-linking, not product mixing

- 423 Traffic may show a small "Transportation options" entry point, but should not host the full transit directory or provider marketplace.
- 423 Transportation may link to current road incidents and traffic conditions from 423 Traffic where relevant to a rider's trip.
- Use separate navigation, landing page, provider records, analytics, advertising inventory, revenue reporting and administration.
- Shared identity, maps, location/geocoding, source infrastructure and authentication may be reused where appropriate; keep product data and permissions logically separated.
- Do not make a user switch products just to read a public road closure or public bus timetable.

## Monetization model for 423 Transportation

1. Free basic public-service information: agency routes, published schedules, service areas, eligibility/access information and official booking links.
2. Verified provider profiles: paid enhanced profiles for private/commercial operators, with clear "Sponsored" or "Featured" labels.
3. Lead generation: customer-request forms routed to opted-in providers, with provider subscription or transparent qualified-lead pricing. Obtain explicit rider consent before sharing contact details.
4. Booking/referral revenue: only where a provider has agreed to the arrangement and booking attribution, cancellation, refund, insurance and consumer-protection responsibilities are defined. Do not charge a public agency or rider merely to view essential public transit information.
5. Local sponsorships and advertising: separate packages for airport transport, taxis, accessible transport, charter services, shuttles, tours and other relevant categories.
6. Provider subscriptions: optional tools for profile management, service-area coverage, availability updates, offer management and performance reporting.
7. Employer, venue and event partnerships: group transport, employee shuttles and event transportation referral arrangements.

Do not promise rides, dispatch, real-time availability, prices or booking confirmations unless a provider integration actually supports them. Start as a verified directory and lead marketplace before building dispatch or payments.

## Provider marketplace data and trust

Each provider record should include:
- business identity, contact details, official website and verification status;
- service categories, counties/municipalities served and mapped service area;
- passenger capacity only if provider-confirmed;
- wheelchair accessibility and vehicle/accessibility details only if verified;
- hours, advance-booking requirements and service limitations;
- booking/contact methods, fare information and payment methods supplied by the provider;
- insurance/licensing/permit verification status where applicable and legally appropriate;
- listing tier, sponsored status, subscription status and campaign attribution;
- customer review/complaint moderation and provider response path.

Separate public agency/operator records from commercial advertiser accounts. A public route listing must not be altered by a paid provider. Clearly disclose sponsored placement, referral relationships and paid lead generation. Do not sell rider trip history or sensitive trip destinations. Collect only the minimum information required to fulfill a rider-requested referral and define retention/deletion rules.

## 423 Transportation page experience

Build a polished, mobile-first standalone destination:
1. Search by origin/destination, town, county and service type.
2. Large category tiles: Public Transit, Rural Rides, Taxi & Car Service, Accessible Rides, Medical Transportation, Airport, Shuttle & Charter.
3. Horizontally swipeable provider cards with real provider imagery, service area, verified attributes and clear contact/booking actions.
4. Dedicated full-width provider detail pages with service coverage, eligibility, accessibility, hours, booking instructions and transparent pricing where supplied.
5. Public-transit route and schedule pages, separated from commercial provider listings.
6. Map layers for fixed routes/stops, on-demand zones and provider service areas; do not depict a service area as a guaranteed route.
7. "Request transportation" lead form only after explaining which provider(s) will receive the request and obtaining consent.
8. Provider enrollment and self-service profile update workflow, with manual verification before a listing receives a verified badge.
9. Sponsored placements that are clearly labeled and never displace critical public-service information.
10. Separate business analytics for profile views, calls, website clicks, qualified leads and attributable bookings.

## Product implementation sequence

1. Create the standalone 423 Transportation product shell, navigation and data model.
2. Publish free, source-attributed public transportation information for CARTA, CUATS and SETHRA.
3. Add commercial provider directory and provider verification process.
4. Add paid enhanced profiles, sponsored placements and separate edition-level reporting.
5. Add opt-in lead referrals with consent, spam protection and provider attribution.
6. Add booking/payment integrations only after provider agreements and operational/legal responsibilities are settled.
7. Keep the 423 Traffic product independently useful and independently monetized.

Status: architectural decision and development specification only. This documentation change does not create the public product, connect providers, establish commercial agreements, or deploy production code.


## Traffic implementation update — 2026-12-01

Development branch: `traffic-intelligence-model-2027`.

Implemented in this branch:
- Refined the traffic page for mobile widths, with swipeable incident cards and official-source cards.
- Added explicit freshness state: snapshots older than 90 minutes or with invalid timestamps are shown as stale, not green/healthy.
- Corrected the four summary counters so they reflect the selected area rather than being distorted by the active type/search filter.
- Expanded incident filtering to include weather and road hazards.
- Improved map placement for line-geometry incidents by choosing the point nearest the queried area instead of blindly using the first coordinate.
- Added a same-origin Worker endpoint at `/api/traffic/weather` that requests active Tennessee NWS alerts, filters for travel-relevant events in Bradley, Polk, Hamilton, McMinn, Rhea, Meigs, Bledsoe, Marion, Grundy and Sequatchie counties, and returns source, retrieval time, severity, affected area, effective/expiry and official alert link.
- Added a mobile weather-alert panel consuming that Worker endpoint.
- Added direct official links to TDOT SmartWay, Tennessee 511, NWS Morristown and USGS Water Data. These links are clearly identified as external official services, not falsely shown as already-integrated feeds.

Still requires upstream access / verification:
- TomTom's current incident snapshot endpoint `https://traffic.423.news/` could not be independently reached from the research environment. The browser code integration exists, but live service health, upstream key, scheduled refresh, and freshness must be checked in the deployed Worker.
- TomTom Traffic Flow (road speeds, free-flow comparison and travel times) is not present in the current snapshot contract. It needs a server-side Worker adapter and credential/configuration verification before it can be called live.
- TDOT SmartWay machine-readable feed/API requires TDOT approval. The page currently links to the official SmartWay service; it does not scrape or misrepresent the external camera viewer as a native feed.
- Waze for Cities requires partner approval; not connected.
- USGS gauge data has not yet been spatially joined to road crossings, so the page does not label gauges as road closures or flood impacts.

Production status: branch-only implementation. No production merge or deployment has occurred. Validate the Worker route and frontend with GitHub Actions, then merge/deploy and verify the live endpoints before marking these integrations active.
