# 423.news Outdoors Expansion

Status: prioritized product specification  
Scope: statewide Tennessee coverage, with an initial East Tennessee / Chattanooga launch.

## Product priority

1. **Outdoors news** — keep the existing Outdoors story feed, but improve its card presentation, deduplicate repeated stories, hide internal image-selection labels, and make editorial/source-status notes concise.
2. **Outdoor topics** — browse by activity and interest:
   - Camping: free, primitive, dispersed, established, RV, and cabin
   - Rivers & paddling: rafting, kayaking, canoeing, tubing, swimming, river access
   - Fishing: bank fishing, boat fishing, trout, fly fishing, bait/tackle
   - Hunting & wildlife: public hunting areas, WMAs, seasons, licenses, wildlife viewing
   - Hiking & trails: waterfalls, overlooks, mountain biking, OHV where permitted
   - Lakes, boating, parks, conservation, outdoor skills and safety
3. **Outdoor events** — dedicated outdoor event filters for guided trips, fishing tournaments, paddling events, trail races, hunting/fishing workshops, park programs, cleanups and community outdoor days. Keep date, time, location, organizer, cost, registration link, and last-verified date.
4. **Camping and river maps** — statewide interactive map with filters and source attribution. Start with Raccoon Mountain, Signal Mountain / Tennessee River Gorge, and then expand to river corridors and public recreation areas across Tennessee.
5. **AI camping and trip planner** — generate practical free-first itineraries from verified public information. Support day trips, overnight, weekend, family, solo, fishing, paddling and accessible options. The planner must distinguish truly free public access from paid sites, permits, parking fees, reservations and license requirements. Do not label a place “free camping” unless an authoritative source confirms camping is allowed there.

## Geographic coverage

Build the map and discovery index by watershed / river corridor, connected travel corridor, community and county. Coverage is not limited to destination pins or county-seat towns: include the smaller communities, tributaries, forest roads, trailheads, public lands, access points and recreation sites between named destinations.

### Ocoee–Hiwassee–Tellico connected coverage corridor

Treat the Ocoee, Hiwassee and Tellico areas—and everything between them—as one continuous priority coverage region. Include, at minimum, the surrounding communities and recreation areas around:

- Copperhill, Ducktown, Ocoee, Benton and Parksville Lake
- Hiwassee River, Reliance, Delano, Etowah, Englewood and Athens
- Madisonville, Tellico Plains, Coker Creek, Tellico River and North River
- Cherokee National Forest districts, connecting forest roads, tributaries, trailheads, waterfalls, campgrounds, public access points and wildlife areas throughout the corridor

Index all relevant outdoor topics across this corridor: hunting and public-land notices, fishing reports and regulations, river flows/releases and paddling conditions, camping and campground status, trail conditions and closures, waterfalls and scenic routes, wildlife/bird reports, conservation, outdoor businesses, events, weather hazards and emergency/road alerts. News coverage and recreation discovery must use the same regional place tags so a story can appear on the relevant river, trail, campground, town or activity page.

Initial coverage list:
- Tennessee River and Tennessee River Gorge
- Ocoee River
- Hiwassee River
- Clinch River
- Pigeon River
- French Broad River
- Nolichucky River
- Watauga River
- Holston River system
- Little Tennessee River
- Cumberland River system
- Caney Fork River
- Duck River
- Elk River
- Buffalo River
- Harpeth River
- Obey River / Big South Fork
- Hatchie, Wolf, Forked Deer and Mississippi river corridors in West Tennessee

Initial featured places:
- Raccoon Mountain and the Tennessee River Gorge
- Signal Mountain, Prentice Cooper and nearby gorge access
- Ocoee / Copper Basin river corridor
- Hiwassee river corridor
- Caney Fork / Center Hill area
- Pigeon River / Smokies corridor
- Expand to statewide public lands, river access and remote recreation areas.

## Source strategy and trust levels

### Tier 1 — official land, access and rules
- Tennessee RiverLine trip planner: https://www.tnriverline.org/planyourjourney
- TVA recreation map: https://www.tva.com/Environment/Recreation/TVA-Recreation-Map
- TVA undeveloped public lands recreation: https://www.tva.com/environment/recreation/recreation-on-undeveloped-tva-public-lands
- TWRA GIS maps: https://comptroller.extglb.tn.gov/twra/gis-maps.html
- TWRA fishing locations: https://www.tn.gov/content/tn/twra/fishing/where-to-fish.html
- TWRA public hunting areas: https://www.tn.gov/twra/hunting/public/hunting-areas.html
- Tennessee State Parks: https://tnstateparks.com/
- US Forest Service, National Park Service and U.S. Army Corps of Engineers land/access/rules pages for their respective jurisdictions.

Use official sources to establish land manager, public access, camping permission, fees, permits, closures, seasons and restrictions. A map pin or social post is never proof of public ownership or legal access.

### Tier 2 — local operators and businesses
Index relevant rafting and paddling outfitters, kayak/canoe rentals, marinas, fishing guides, bait-and-tackle shops, hunting/fishing supply stores, campgrounds and outdoor retailers. Capture business name, river/area served, verified address, official website, phone, activity, season, booking/contact link and last-checked timestamp. Ask businesses for updates and accept corrections.

Initial business/source discovery examples:
- Ocoee River outfitters and camp operators in Copperhill, Ocoee and Benton
- Pigeon River outfitters in Hartford
- Caney Fork Outdoors and other locally verified river-area tackle shops
- Statewide independent bait/tackle and hunting/fishing suppliers

### Tier 3 — community and social discovery
Monitor publicly accessible river groups/pages, public Facebook pages, public Instagram posts, YouTube channels, local outdoor forums, outfitters' social pages, fishing reports and community-submitted field updates. Treat these as leads, not authoritative proof. Store the original source link, author/page, post date, area, summary, confidence and verification status. Do not scrape private groups or expose private user information. Reconfirm closures, water conditions, access rights and safety-critical claims with official agencies or operators before presenting them as facts.

## Interactive map requirements

Map layers:
- River lines, lakes, dams and watershed boundaries
- Public boat ramps, carry-in access, bank-fishing access and marinas
- Public campgrounds, primitive/dispersed camping areas where expressly allowed
- State parks, state forests, WMAs, national forests, national recreation areas and TVA public lands
- Trailheads, hiking routes, waterfalls, overlooks and mountain-bike / OHV trail systems
- Outfitters, bait/tackle shops, fishing guides and outdoor supply stores
- Outdoor events and community-submitted reports
- Current alerts: river releases, water levels, flood warnings, fire danger, closures and access restrictions when reliable feeds are available

Every location record should include a source URL, managing authority, access/camping status, fees/permits, restrictions, coordinates, last verified date and confidence. Mark unknown or unverified details clearly. Include a “report a correction” path.

## AI camping plan requirements

Inputs:
- Starting town or chosen area
- Dates / number of nights
- Number of people and ages where relevant
- Tent, vehicle, RV, hammock or no-gear preference
- Activities (fishing, hiking, paddling, swimming, wildlife, quiet getaway)
- Budget, with a free-first option
- Drive-time limit, walking distance and accessibility needs
- Facilities required (toilets, water, cell service, parking)

Plan output:
- A ranked itinerary with map points and navigation links
- Exact land manager and source links for every proposed overnight location
- Explicit status: free and allowed, fee/permit required, reservation required, or not verified
- Parking, water, toilets, fire rules, pets, waste disposal and seasonal restrictions
- River flow / dam release / weather checks when relevant
- Nearby bait/tackle, outfitters, supplies and emergency services
- Gear checklist, food/water plan, estimated cost and backup location
- Clear warnings when a site is remote, has limited cell service, requires a permit, or is not confirmed for overnight use

The AI must never invent campsites, imply that remote land is public, recommend trespassing, or promise a free site without an authoritative source. If the data is insufficient, ask the user to choose another location or present a clearly labeled unverified lead—not a recommendation.

## Editorial and freshness rules

- Separate news stories, events, directory listings, live conditions and user reports.
- Deduplicate syndicated / repeated stories while retaining useful source links.
- Display concise source attribution and a clear “last checked” time for dynamic details.
- Mark social/community reports as unverified until corroborated.
- Do not show raw image prompt labels or internal editorial metadata in public cards.
- English and Spanish support should be included in navigation, filters, forms and planner output.
- Do not claim live map coverage or automated feeds until the data source, refresh process and deployment have been tested.

## Delivery phases

1. Outdoors page UX cleanup and statewide category navigation.
2. Verified directory and outdoor events feed.
3. Tennessee river / public-land map with official data layers.
4. AI planner interface and safe, source-grounded plan generation.
5. Public social-source intake, business update workflow, freshness monitoring and mobile alerts for material closures / hazards.

## Cherokee National Forest + Western North Carolina border expansion

This is a required core region, not an optional future phase. Cover the full Cherokee National Forest in Tennessee and continue across the state line into the adjoining western North Carolina mountain recreation region. Index both Cherokee National Forest geographic areas and their river valleys, roads, trailheads, campgrounds, horse camps, shelters, and designated dispersed-camping zones. Great Smoky Mountains National Park is a separate land manager and must have its own map layer, permits, and camping rules.

### Cherokee National Forest campground inventory seed

Use the live Recreation.gov Cherokee National Forest gateway as the initial inventory source. Its current gateway listing reports 35 campground / recreation facilities; ingest the live source rather than hard-coding prices or availability. Initial facility names to index and verify individually:

- Backbone Rock Campground
- Big Oak Cove Campground
- Birch Branch Campground
- Cardens Bluff Campground
- Chilhowee Campground
- Chilhowee Group Camp
- Dennis Cove Campground
- Davis Branch Campground
- Houston Valley
- Holder Cove Campground
- Holly Flats Campground
- Horse Creek Recreation Area
- Indian Boundary
- Jacobs Creek Campground
- Jake Best Campground
- Katy Branch
- Little Oak Campground
- Lost Corral Horse Camp
- McNabb Creek Group
- North River Campground
- Old Forge Campground
- Parksville Lake RV Campground
- Paint Creek Campground
- Rock Creek Recreation Area
- Rough Ridge Campground
- Round Mountain Campground
- Spivey Cove Campground
- State Line Campground
- Thunder Rock Campground
- Watauga Point Recreation Area

The gateway also lists pavilions / day-use facilities, including Backbone Rock Recreation Area Pavilions, Horse Creek Pavilion, Quinn Springs Pavilion and The Laurels Picnic Area Pavilions. Keep day-use facilities out of overnight camping results unless overnight camping is expressly permitted.

Important Cherokee subregions and water corridors:
- Ocoee River / Parksville Lake / Chilhowee Recreation Area
- Hiwassee River / Reliance / Appalachia Powerhouse area
- Tellico River / North River / Bald River Falls vicinity
- Citico Creek and Citico Creek Wilderness access
- Watauga Lake / Watauga River / Dennis Cove
- Nolichucky River / Erwin / Chestoa and adjoining forest access
- Paint Creek / Greeneville / Horse Creek
- Doe River / Roan Mountain / Backbone Rock
- Big Frog Wilderness and Big Creek access
- Unaka Mountain and adjoining high-country trail systems
- Cherokee forest roads, horse trails and designated OHV routes where currently open

### Western North Carolina adjoining forest inventory seed

Include both Nantahala and Pisgah National Forests, with official ranger-district boundaries and local restrictions. Initial known managed camping inventory to verify:

**Pisgah National Forest**
- Davidson River Campground
- North Mills River Campground
- Lake Powhatan Campground
- Sunburst Campground
- Wolf Ford Horse Camp
- Cove Creek Group Camp
- Wash Creek Group Horse Camp
- Kykundall Group Camp

Also ingest official designated roadside camping datasets / maps for Pisgah Ranger District. These sites are not interchangeable with unrestricted dispersed camping: show only currently designated numbered sites and the applicable district rules. Forest Service map labels include Lickstone Ridge, Henderson Reservoir, Upper Cove Creek, Headwaters, Avery Creek, Yellow Gap and Wash Creek corridors; map official site geometry when available, not approximate pins inferred from label text.

**Nantahala National Forest / western NC**
- Fires Creek / Bristol Campground
- Huskins Branch Hunters Camp
- Standing Indian Campground
- Appletree Campground
- Kimsey Creek Camp
- Hurricane Creek Camp
- Bristol Fields Horse Camp
- Cheoah Point Campground and other managed recreation sites as confirmed by current Forest Service / Recreation.gov records

Include Tusquitee, Cheoah, Nantahala and other applicable ranger-district areas, plus Hiwassee, Nantahala, Little Tennessee, Cheoah, Fires Creek and adjoining river watersheds. Do not show a former or closed campground as open: for example, Hanging Dog on Hiwassee Lake is described by the local tourism source as day-use, not a reopened campground. Confirm current status with the Forest Service before recommending it as an overnight destination.

### Adjacent protected areas: separate management layers

- Great Smoky Mountains National Park (Tennessee and North Carolina): developed campgrounds, backcountry campsites and shelters; show the park's own reservation / permit system and bear-food rules.
- Blue Ridge Parkway: show Parkway campgrounds and closures separately; do not imply that roadside pull-offs or overlooks allow overnight camping.
- Appalachian Trail corridor: shelters, designated overnight sites, local camping restrictions and food-storage requirements. Rules differ between Cherokee NF, Pisgah NF and Great Smoky Mountains National Park.
- State parks, state forests, wildlife management areas, TVA lands and USACE reservoirs: preserve each land manager's own rules and camping permissions.

### Cherokee / North Carolina source directory

Official or primary sources to ingest and refresh:
- Recreation.gov Cherokee National Forest gateway: https://www.recreation.gov/gateways/1048
- Recreation.gov Cherokee campground gateway: https://www.recreation.gov/camping/gateways/1048
- US Forest Service Cherokee National Forest: https://www.fs.usda.gov/cherokee
- US Forest Service National Forests in North Carolina: https://www.fs.usda.gov/nfsnc
- Great Smoky Mountains National Park camping: https://www.nps.gov/grsm/planyourvisit/camping.htm
- Appalachian Trail Conservancy camping regulations: https://appalachiantrail.org/experience/hike-the-trail/essential-skills/camping-shelters/camping-regulations/
- Recreation.gov individual facility records and reservation links
- Local tourism / visitor bureaus as discovery sources only; verify rules and current status with the land manager.

### Regional operator / community sources

Add verified local businesses and public community sources around:
- Ocoee / Copperhill / Ducktown / Benton
- Reliance / Hiwassee / Delano
- Tellico Plains / Coker Creek
- Erwin / Unicoi / Nolichucky
- Johnson City / Watauga Lake / Roan Mountain
- Hartford / Pigeon River
- Murphy / Andrews / Hayesville / Nantahala
- Bryson City / Nantahala Gorge
- Cherokee / Maggie Valley / Waynesville / Pisgah
- Asheville / Brevard / Pisgah Ranger District

Business categories: river outfitters, rafting companies, kayak/canoe rentals, fishing guides, fly shops, bait-and-tackle stores, hunting/fishing supply shops, campgrounds, horse outfitters, bike shops, shuttle providers and outdoor guide services. Treat businesses as directory leads until official identity, address, service area and current status are verified. Public social pages and community groups can surface fishing reports, river conditions, trail changes and events, but cannot establish legal access or camping permission.

### Data completeness and quality gates

- Aim for a complete searchable inventory of all currently listed managed campgrounds and designated camping areas in Cherokee, Nantahala, Pisgah and Great Smoky Mountains National Park; do not claim completeness until each managing authority's current inventory has been reconciled.
- Import official Recreation.gov / USFS / NPS facility IDs and source URLs where available. Keep stable source IDs to prevent duplicate records.
- Distinguish developed campground, primitive campground, designated roadside site, dispersed camping zone, backcountry campsite, shelter, horse camp, group camp, day-use area and private campground.
- For every site, store coordinates / geometry, land manager, official facility name and ID, overnight permission, booking method, fees, amenities, vehicle limits, road access, seasonal dates, fire restrictions, bear-food rules, water status, toilets, accessibility, pets, stay limits, closures, source URL, last checked and verification state.
- Do not infer that an area permits camping because it is national forest, beside a river, shown on a user map, or mentioned in a social post. Some areas require designated sites or have corridor-specific restrictions.
- Show “rules not verified — contact ranger district” rather than generating a free-camping claim when authoritative current rules are unavailable.
- Refresh alerts and closures before generating any trip plan. Display source timestamps and allow visitors to report outdated information.


## Sitewide editorial priority — Ocoee–Hiwassee–Tellico corridor

This corridor is a top-priority coverage zone across 423.news, not merely an Outdoors-page destination. Apply its geographic signals to the general news desk, Claudia Green's story discovery and draft ranking, public/local news feeds, alerts, search, topic pages, and relevant community coverage. A story about the corridor may belong in general News, Public Safety, Weather, Government, Business, Schools, Sports or Outdoors; classify by its actual subject and retain the corridor location tags rather than forcing every item into the Outdoors section.

Prioritize verified, materially relevant reporting about Copperhill, Ducktown, Ocoee, Benton, Parksville Lake, Reliance, Delano, Etowah, Englewood, Athens, Madisonville, Tellico Plains, Coker Creek and communities, roads, rivers and public lands between them. Include variants and common spellings (including Telico/Oecoe) as discovery terms, but normalize published place names. Geographic priority must never override verification, urgency, public impact or editorial relevance. Do not label a story local solely because a publisher is nearby or a keyword appears incidentally; require a substantive connection to the people, place, services, institutions or events covered.

Use consistent region metadata so one verified story can surface in the general news feed and also be discoverable on the matching town, river, trail, campground, event or activity page. Preserve its original source, publication date, article URL, and verification status.

## Coverage expansion — Ocoee to Tellico corridor

The Ocoee, Hiwassee and Tellico areas are a single connected priority coverage region, including all communities and outdoor recreation areas between them. The public Outdoors hub now has a dedicated corridor overview covering Copperhill, Ducktown, Ocoee, Benton, Parksville Lake, Reliance, Delano, Etowah, Englewood, Athens, Madisonville, Tellico Plains and Coker Creek, plus connecting Cherokee National Forest lands, tributaries, trails, campgrounds and access areas.

Apply the same corridor tags to outdoor news, local reports, events, maps and recreation listings. Include trail/road/forest closures, campground status, river levels and releases, fishing updates, hunting notices, wildlife, conservation, hazards and community outdoor events. This is a geographic coverage commitment; it does not imply that live feeds, maps or alerts are already connected.

## Implementation update — 2026-12-06

Phase 1 public-facing hub has been added as `outdoors.html` and the main 423.news Outdoors navigation now links to it. The page includes activity discovery, public hunting resource links, river/fishing corridors, Cherokee/Pisgah/Nantahala/Smokies camping entry points, hiking and scenic trip ideas, wildlife/birding locations, seasonal planning reminders, sample itineraries, and a date-based trip-draft builder with activity-specific verification checklists. A basic language toggle is included for the hero content; full-page English/Spanish translation remains a follow-up.

This is a committed repository change, not a claim that production deployment has occurred. The trip builder currently creates a local planning draft and official verification links; it does not query live campsite availability, weather, river gauges, event calendars, licenses, hunting boundaries, or AI services. The searchable facility database, geospatial layers, source refresh jobs, local operator directory, event ingestion and server-backed AI planner remain future implementation phases. The live page could not be independently opened through the web preview during this update, so production rendering still needs deployment/browser verification.
