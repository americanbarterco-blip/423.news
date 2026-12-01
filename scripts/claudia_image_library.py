#!/usr/bin/env python3
"""Select a categorized Claudia editorial illustration fallback for published stories.

The public image files are hosted in Supabase Storage bucket
claudia-editorial-library. Original source imagery must take precedence.
"""
from __future__ import annotations
import hashlib, json, re, urllib.parse
from pathlib import Path

LIBRARY_PATH = Path(__file__).resolve().parents[1] / "claudia-green-editorial-image-library.html"
CATALOG = {
    "law": ["set_b_police_cruiser_response.jpg","set_b_handcuffs_law_enforcement_symbol.jpg","set_b_courtroom_gavel.jpg","set_c_police_cruiser_lights.jpg","set_c_legal_gavel.jpg"],
    "fire": ["set_b_fire_engine_response.jpg","set_c_firefighter_at_scene.jpg"],
    "ems": ["set_b_ems_ambulance_response.jpg","set_c_ems_ambulance.jpg"],
    "weather": ["set_b_tornado_rural_landscape.jpg","set_b_lightning_storm.jpg","set_b_winter_road_snowplow.jpg","set_b_flooded_neighborhood.jpg","set_c_tornado_field.jpg","set_c_hurricane_satellite.jpg","set_c_lightning_over_trees.jpg","set_c_snowy_mountain_road.jpg"],
    "outdoors": ["set_b_tennessee_waterfall.jpg","set_b_white_tailed_deer.jpg","set_b_wild_turkey.jpg","set_b_freshwater_fishing.jpg","set_b_outdoor_hunting.jpg","set_b_atv_trail_riding.jpg","set_b_sunset_lake_fishing.jpg","set_b_camping_tent.jpg","set_c_smoky_mountains_sunrise.jpg","set_c_sunset_fishing.jpg","set_c_white_tailed_deer.jpg","set_c_wild_turkey.jpg","set_c_community_gardening.jpg","set_c_forest_boardwalk.jpg","set_c_outdoor_hiker_sunset.jpg","set_c_tennessee_lake_boat.jpg"],
    "government": ["set_b_tennessee_state_flag.jpg","set_b_us_capitol_government.jpg","set_c_tennessee_state_flag.jpg","set_c_tennessee_courthouse.jpg"],
    "politics": ["set_b_voting_ballot.jpg","set_c_voting_booth.jpg"],
    "sports": ["set_b_american_football.jpg","set_b_basketball.jpg","set_b_baseball_glove.jpg","set_b_soccer_ball.jpg","set_b_softball_glove.jpg","set_b_golf_ball.jpg","set_b_tennis_racket.jpg","set_c_football_stadium.jpg","set_c_basketball_hoop.jpg","set_c_american_football.jpg","set_c_baseball.jpg","set_c_high_school_football_team.jpg","set_c_cheerleader.jpg"],
    "food": ["set_b_local_burger_restaurant.jpg","set_b_pizza_food.jpg","set_b_coffee_shop.jpg","set_b_fresh_salad.jpg","set_c_restaurant_burger.jpg","set_c_coffee_latte.jpg"],
    "business": ["set_b_warehouse_logistics.jpg","set_b_local_retail_storefront.jpg","set_b_construction_tools_safety.jpg","set_c_shop_local_sign.jpg","set_c_construction_hard_hat.jpg","set_c_auto_mechanic.jpg","set_c_local_shop_open.jpg"],
    "education": ["set_b_school_bus.jpg","set_b_students_walking.jpg","set_b_graduation_cap_diploma.jpg","set_c_school_bus.jpg","set_c_student_backpack.jpg","set_c_school_campus.jpg"],
    "health": ["set_b_hospital_building.jpg","set_c_healthcare_clinician.jpg","set_c_medical_helicopter.jpg"],
    "events": ["set_b_community_concert.jpg","set_b_fireworks_celebration.jpg","set_b_community_event_calendar.jpg","set_c_live_music_concert.jpg"],
    "transportation": ["set_b_road_construction_excavator.jpg","set_b_fuel_station.jpg","set_b_electric_vehicle_charging.jpg","set_c_road_construction.jpg","set_c_interstate_highway_sign.jpg"],
    "community": ["set_b_chattanooga_skyline_sunset.jpg","set_b_downtown_main_street.jpg","set_c_chattanooga_bridge_at_night.jpg","set_c_downtown_main_street.jpg","set_c_cleveland_tennessee_water_tower.jpg"],
    "agriculture": ["set_b_farmers_market_produce.jpg","set_c_tennessee_farm_barn.jpg","set_c_farmers_market.jpg"],
    "real_estate": ["set_b_home_for_sale.jpg"],
    "technology": ["set_b_home_entertainment.jpg"],
    "branding": ["set_c_423_news_branding_reference.jpg"],
    "general": ["set_c_outdoor_hunter.jpg"]
}

def category_for(lead, classification):
    text = (str(lead.get("title") or "") + " " + str(lead.get("summary") or "")).lower()
    if any(x in text for x in ("police","sheriff","arrest","crime","court","judge","lawsuit","charged")): return "law"
    if any(x in text for x in ("fire department","firefighter","structure fire","wildfire")): return "fire"
    if any(x in text for x in ("ambulance","ems","medical response","rescue squad")): return "ems"
    if any(x in text for x in ("tornado","storm","weather","flood","rain","snow","wind warning","lightning")): return "weather"
    if any(x in text for x in ("crash","traffic","road closure","highway","bridge closure","detour")): return "transportation"
    if any(x in text for x in ("election","ballot","candidate","campaign","vote")): return "politics"
    if any(x in text for x in ("restaurant","food","coffee","menu","chef","pizza","burger")): return "food"
    if any(x in text for x in ("business","store","shop","company","jobs","employer","opening","closing")): return "business"
    if any(x in text for x in ("school","student","teacher","district","college","university","graduation")): return "education"
    if any(x in text for x in ("hospital","healthcare","clinic","health department")): return "health"
    if any(x in text for x in ("concert","festival","parade","event","fair","celebration")): return "events"
    if any(x in text for x in ("farm","agriculture","crop","livestock","farmers market")): return "agriculture"
    if any(x in text for x in ("hunting","fishing","hiking","trail","wildlife","outdoors","park","camping")): return "outdoors"
    if any(x in text for x in ("city council","county commission","mayor","government","legislation","ordinance")): return "government"
    section = str(classification.get("section") or "news").lower()
    topic = str(classification.get("topic") or "").lower()
    if section == "sports" or topic == "sports": return "sports"
    if section == "schools" or topic == "education": return "education"
    if section == "government" or topic == "government": return "government"
    if section == "outdoors" or topic == "outdoors": return "outdoors"
    if topic == "weather": return "weather"
    if topic == "traffic": return "transportation"
    if topic == "business": return "business"
    if topic == "public_safety": return "law"
    if topic == "community": return "community"
    return "community"

def select_library_image(lead, classification, supabase_url=None):
    """Return a public Storage URL for a verified category-matched library image.

    The workflow installs the original files into the public
    claudia-editorial-library bucket before publishing. Use a compact URL in
    news_posts.image_url rather than storing a large Base64 blob in Postgres.
    """
    category = category_for(lead, classification)
    choices = CATALOG.get(category) or CATALOG["community"]
    seed = str(lead.get("id") or lead.get("url") or lead.get("title") or "423-news")
    index = int(hashlib.sha256(seed.encode("utf-8")).hexdigest()[:8], 16) % len(choices)
    filename = choices[index]
    library = LIBRARY_PATH
    if not library.is_file():
        return None
    try:
        source = library.read_text(encoding="utf-8")
        match = re.search(r'<script id="claudia-image-data" type="application/json">(.*?)</script>', source, re.S)
        if not match:
            return None
        records = json.loads(match.group(1))
        selected = next((item for item in records if item.get("category") == category and item.get("filename") == filename), None)
        if selected is None:
            alternatives = [item for item in records if item.get("category") == category]
            if alternatives:
                selected = alternatives[index % len(alternatives)]
        if not selected or not str(selected.get("data", "")).startswith("data:image/jpeg;base64,"):
            return None
        # The storage installer preserves category/filename folders from the ZIP.
        if supabase_url:
            path = "/".join(urllib.parse.quote(part, safe="") for part in (category, str(selected.get("filename") or filename)))
            return supabase_url.rstrip("/") + "/storage/v1/object/public/claudia-editorial-library/" + path
        # Retain a local/test fallback when no Supabase project URL is supplied.
        return selected["data"]
    except (OSError, ValueError, TypeError, json.JSONDecodeError) as exc:
        print("Could not read embedded Claudia image library: " + str(exc)[:180])
    return None

def image_caption(category):
    return "Illustrative image — representative artwork, not a photograph of this specific event."
