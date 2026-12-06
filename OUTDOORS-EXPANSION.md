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

Build the map and discovery index by watershed / river corridor as well as county. Initial coverage list:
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
