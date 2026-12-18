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

# Whole-word terms (a trailing s/es/ed is allowed) so "ems" never matches "systems", "rain" never
# matches "train", and "park" never matches "parking".
CATEGORY_TERMS = {
    "law": ["police","sheriff","deputy","deputies","arrest","arrested","crime","court","judge","lawsuit","charged","charges","indicted","sentenced","suspect","jail","prison","investigators","district attorney","predator","homicide","murder","shooting","trial","gun","firearm"],
    "fire": ["fire department","firefighter","structure fire","house fire","wildfire","brush fire","fire crews","fire chief","fire engine"],
    "ems": ["ambulance","ems","rescue squad","paramedic","medical response"],
    "weather": ["tornado","storm","weather","flood","flooding","rain","snow","wind warning","lightning","winter weather","hurricane","thunderstorm","severe weather"],
    "transportation": ["crash","traffic","road closure","highway","interstate","detour","bridge closure","road construction","lane closure","roadwork","wreck","collision","rollover","road closed","i-24","i-75","i-59","i-124","us-27"],
    "politics": ["election","ballot","candidate","campaign","voter"],
    "food": ["restaurant","food","coffee","menu","chef","pizza","burger","bakery"],
    "business": ["business","store","shop","company","jobs","employer","grand opening","layoffs","factory"],
    "education": ["school","student","teacher","school board","college","university","graduation"],
    "health": ["hospital","healthcare","clinic","health department"],
    "events": ["concert","festival","parade","fireworks","celebration","county fair"],
    "agriculture": ["farm","farmer","agriculture","crop","livestock","farmers market"],
    "outdoors": ["hunting","fishing","hiking","trail","wildlife","outdoors","camping","state park","national park"],
    "government": ["city council","council","county commission","commissioner","mayor","government","legislation","ordinance","legislature"],
    "real_estate": ["housing","real estate","home sales","mortgage","apartment","rezoning","affordable housing"],
    "sports": ["football","basketball","baseball","softball","soccer","golf","tennis","playoff","championship"],
}
PRIORITY = list(CATEGORY_TERMS)
MIN_SCORE = 3  # one headline hit, or a summary hit plus a body hit

# Terms that pick the best file inside a category (matched against the story text).
FILE_HINTS = {
    "handcuffs": ["arrest","charged","charges","suspect","predator","jail"],
    "gavel": ["court","judge","lawsuit","sentenced","trial","indicted","jury"],
    "courtroom": ["court","judge","trial","jury"],
    "cruiser": ["police","sheriff","deputy","investigators","shooting","crash"],
    "engine": ["fire department","structure fire","house fire","fire engine"],
    "firefighter": ["firefighter","fire crews","fire chief"],
    "tornado": ["tornado"],"lightning": ["lightning","thunderstorm","storm"],"snowplow": ["snow","winter weather"],
    "snowy": ["snow","winter weather"],"flooded": ["flood","flooding","rain"],"hurricane": ["hurricane"],
    "deer": ["deer","hunting"],"turkey": ["turkey"],"fishing": ["fishing","fish"],"hunting": ["hunting","hunter"],
    "hunter": ["hunting","hunter"],"atv": ["atv"],"waterfall": ["waterfall","trail","hiking"],"camping": ["camping"],
    "flag": ["flag","state"],"capitol": ["congress","capitol","legislature","federal"],"courthouse": ["courthouse","county commission"],
    "ballot": ["ballot","election","voter"],"voting": ["voting","voter","election"],
    "football": ["football"],"basketball": ["basketball"],"baseball": ["baseball"],"softball": ["softball"],
    "soccer": ["soccer"],"golf": ["golf"],"tennis": ["tennis"],
    "burger": ["burger"],"pizza": ["pizza"],"coffee": ["coffee"],"salad": ["salad"],
    "bus": ["bus"],"graduation": ["graduation","diploma"],"campus": ["campus","college","university"],"backpack": ["student"],
    "construction": ["construction","road construction","roadwork"],"excavator": ["road construction","roadwork"],
    "fuel": ["fuel","gas price"],"charging": ["electric vehicle","charging"],"interstate": ["interstate","highway","i-24","i-75","i-59","i-124","us-27","crash","wreck","collision","rollover","road closure","road closed","lane closure"],
    "warehouse": ["warehouse","logistics","distribution"],"retail": ["store","retail"],"mechanic": ["mechanic","auto repair"],
    "concert": ["concert","music"],"fireworks": ["fireworks"],"calendar": ["festival","event"],
    "hospital": ["hospital"],"helicopter": ["helicopter","life force"],"clinician": ["clinic","doctor","nurse"],
    "ambulance": ["ambulance","ems"],"skyline": ["downtown","chattanooga"],"bridge": ["bridge","walking bridge"],
    "farmers": ["farmers market"],"barn": ["farm","barn"],"sale": ["for sale","housing","home sales"],
}

# Filename words that describe the picture but say nothing about the story. Without this,
# "single-vehicle crash" matched the "vehicle" in electric_vehicle_charging.
GENERIC_TOKENS = {"vehicle","vehicles","electric","local","response","scene","symbol","enforcement",
                  "reference","building","home","open","sign","public","main","street","night","sunset",
                  "sunrise","landscape","food","fresh","shop","at","of","in","the","over","with","for"}

def _count(text, term):
    return len(re.findall(r"(?<![a-z0-9])" + re.escape(term) + r"(?:s|es|ed)?(?![a-z0-9])", text))

def _category_scores(lead, body=""):
    title = str(lead.get("title") or "").lower()
    summary = str(lead.get("summary") or "").lower()
    body = str(body or "").lower()
    scores = {}
    for category, terms in CATEGORY_TERMS.items():
        score = 0
        for term in terms:
            if _count(title, term): score += 3
            if _count(summary, term): score += 2
            if _count(body, term): score += 1
        if score: scores[category] = score
    return scores

def _section_category(classification):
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
    if section == "community" or topic == "community": return "community"
    return None

def _matched_category(lead, classification, body=""):
    """Best-supported category, or None. Never defaults to an unrelated picture, and a tie
    between two different subjects is treated as no match unless the section settles it."""
    scores = _category_scores(lead, body)
    strong = {c: v for c, v in scores.items() if v >= MIN_SCORE}
    fallback = _section_category(classification)
    if strong:
        top = max(strong.values())
        leaders = [c for c in PRIORITY if strong.get(c) == top]
        if len(leaders) == 1: return leaders[0]
        return fallback if fallback in leaders else None
    return fallback

def category_for(lead, classification):
    return _matched_category(lead, classification) or "community"

def _best_file(category, lead, body, seed):
    choices = CATALOG.get(category) or []
    if not choices: return None
    text = " ".join(str(lead.get(k) or "") for k in ("title", "summary")).lower() + " " + str(body or "").lower()
    def score(name):
        tokens = [t for t in re.split(r"[^a-z0-9]+", name.lower().rsplit(".", 1)[0]) if t not in ("set", "b", "c")]
        hits = 0
        for token in tokens:
            if token in GENERIC_TOKENS and token not in FILE_HINTS: continue
            for term in FILE_HINTS.get(token, [token]):
                if _count(text, term): hits += 1
        return hits
    best = max(score(n) for n in choices)
    top = [n for n in choices if score(n) == best]
    return top[int(hashlib.sha256(seed.encode("utf-8")).hexdigest()[:8], 16) % len(top)]

def match_library_image(lead, classification, body="", supabase_url=None):
    """Return {"url","category","filename"} for a library image that fits the story, or None."""
    category = _matched_category(lead, classification, body)
    if not category or not LIBRARY_PATH.is_file(): return None
    seed = str(lead.get("id") or lead.get("url") or lead.get("title") or "423-news")
    filename = _best_file(category, lead, body, seed)
    if not filename: return None
    try:
        source = LIBRARY_PATH.read_text(encoding="utf-8")
        match = re.search(r'<script id="claudia-image-data" type="application/json">(.*?)</script>', source, re.S)
        if not match: return None
        records = json.loads(match.group(1))
        selected = next((i for i in records if i.get("category") == category and i.get("filename") == filename), None)
        if selected is None:
            alternatives = [i for i in records if i.get("category") == category]
            if alternatives:
                selected = alternatives[int(hashlib.sha256(seed.encode("utf-8")).hexdigest()[:8], 16) % len(alternatives)]
                filename = str(selected.get("filename") or filename)
        if selected is None or not str(selected.get("data", "")).startswith("data:image/jpeg;base64,"): return None
        if supabase_url:
            path = "/".join(urllib.parse.quote(part, safe="") for part in (category, filename))
            url = supabase_url.rstrip("/") + "/storage/v1/object/public/claudia-editorial-library/" + path
        else:
            url = selected["data"]
        return {"url": url, "category": category, "filename": filename}
    except (OSError, ValueError, TypeError, json.JSONDecodeError) as exc:
        print("Could not read embedded Claudia image library: " + str(exc)[:180])
    return None

def select_library_image(lead, classification, supabase_url=None):
    """Return a public Storage URL for a story-matched library image, or None when nothing fits."""
    found = match_library_image(lead, classification, "", supabase_url)
    return found["url"] if found else None

def image_caption(category):
    return "Illustrative image — representative artwork, not a photograph of this specific event."
