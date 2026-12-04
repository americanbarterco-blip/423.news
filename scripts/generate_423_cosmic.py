#!/usr/bin/env python3
"""Generate original Horoscopes daily readings from licensed astrology data."""
from __future__ import annotations
import json, os, time, urllib.error, urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path

SIGNS = ["aries","taurus","gemini","cancer","leo","virgo","libra","scorpio","sagittarius","capricorn","aquarius","pisces"]
BASE = "https://api.cosmyday.com"
UA = "423.news-horoscopes/1.0 (editorial horoscopes; contact: editor@423.news)"

def get_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=25) as response:
        return json.loads(response.read().decode("utf-8"))

def gemini(prompt: str):
    key = os.environ.get("GEMINI_API_KEY", "")
    if not key:
        raise RuntimeError("Missing GEMINI_API_KEY GitHub Actions secret")
    model = os.environ.get("GEMINI_MODEL") or "gemini-3.5-flash-lite"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    body = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.8,
            "responseMimeType": "application/json",
            "maxOutputTokens": 8192
        }
    }
    data = json.dumps(body).encode("utf-8")
    payload = None
    for attempt in range(4):
        req = urllib.request.Request(
            url,
            data=data,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": key
            },
            method="POST"
        )
        try:
            with urllib.request.urlopen(req, timeout=120) as response:
                payload = json.loads(response.read().decode("utf-8"))
            break
        except urllib.error.HTTPError as exc:
            if exc.code not in (429, 500, 502, 503, 504) or attempt == 3:
                detail = exc.read().decode("utf-8", errors="replace")[:1000]
                raise RuntimeError(f"Gemini API returned HTTP {exc.code}: {detail}") from exc
            time.sleep(2 ** attempt)
    if payload is None:
        raise RuntimeError("Gemini generation did not return a response")
    candidates = payload.get("candidates") or []
    if not candidates:
        raise RuntimeError("Gemini returned no candidates")
    parts = candidates[0].get("content", {}).get("parts", [])
    response_text = "".join(part.get("text", "") for part in parts)
    if not response_text:
        raise RuntimeError("Gemini returned an empty response")
    try:
        return json.loads(response_text)
    except json.JSONDecodeError as exc:
        raise RuntimeError("Gemini returned invalid JSON") from exc

def main():
    now = datetime.now(ZoneInfo("America/New_York"))
    date = now.date().isoformat()
    # CosmyDay explicitly permits commercial use with visible attribution.
    daily = get_json(BASE + "/content/daily")
    transit = get_json(BASE + "/content/transit")
    # Match the public page's two-week event window so the Spanish edition
    # includes translated event titles and descriptions, not just the daily signs.
    events = get_json(BASE + "/events/upcoming?days=14&min_importance=45")
    research = {"date":date,"daily_reference":daily,"transit_reference":transit,"upcoming_sky_events":events}
    prompt = """Claudia Green is the research and production assistant for 423.news. The in-house psychic and horoscope personality presenting the readings is Seraphina. Write the complete original daily horoscope edition in Seraphina's warm, perceptive, intuitive, gently mystical voice. She should sound like a polished modern psychic reader: vivid but grounded, emotionally perceptive, inviting, confident and never theatrical or frightening. Address the reader directly. Use evocative language sparingly, then translate each insight into a clear practical reflection. Claudia gathers and verifies the supplied astrology material; Seraphina is the named host and personality. Do not claim supernatural certainty or guaranteed predictions.
Use the supplied astrology material only as research context. Do not copy sentences, distinctive phrasing, or structure from Astrodienst, AstroStyle, or any reference horoscope. Synthesize the broad themes with the transit and sky-event data, and write fresh, useful interpretations for each zodiac sign.
Return ONLY JSON with this exact shape:
{"sky_summary":"2 concise sentences describing verified sky activity and its astrology symbolism","signs":{"aries":{"headline":"short original theme","love":"1-2 concise sentences","career":"1-2 concise sentences","money":"1-2 concise sentences","wellness":"1-2 concise sentences","focus":"2-5 words"}, ... all 12 signs ...}}
All 12 sign keys are required. Avoid deterministic predictions, medical claims, guaranteed outcomes, and specific financial instructions. Money readings should be reflective, not investment advice. Never invent planetary positions or aspects not supported by the supplied data. If the data does not support a specific claim, describe it as a general reflective theme. Keep each sign distinct; do not recycle the same advice. Give each sign a memorable intuitive theme, then connect love, career, money and wellness to recognizable choices and emotional patterns. Keep every reading field concise (about 12–22 words per field) so the complete 12-sign JSON remains valid within the model output limit. Use warm, perceptive, gently mystical but grounded language for a general US audience. Never frighten readers with ominous predictions. The date is """ + date + ".\nASTROLOGY RESEARCH JSON:\n" + json.dumps(research, ensure_ascii=False)[:50000]
    result = gemini(prompt)
    if not isinstance(result,dict) or not isinstance(result.get("signs"),dict):
        raise RuntimeError("Model returned an invalid edition")
    missing=[s for s in SIGNS if not isinstance(result["signs"].get(s),dict)]
    if missing:
        raise RuntimeError("Missing sign readings: " + ", ".join(missing))
    required=["headline","love","career","money","wellness","focus"]
    for sign in SIGNS:
        for field in required:
            value=result["signs"][sign].get(field)
            if not isinstance(value,str) or not value.strip():
                raise RuntimeError(f"Incomplete reading: {sign}.{field}")
    edition={"date":date,"date_label":now.strftime("%A, %B %-d, %Y"),"generated_at":datetime.now(ZoneInfo("UTC")).isoformat(),
             "sky_summary":str(result.get("sky_summary","")),"host":"Seraphina","editorial_research_by":"Claudia Green","signs":result["signs"],
             "sources":[{"name":"CosmyDay Astrology API","url":"https://cosmyday.com/api-docs","role":"licensed daily horoscope and sky-event research; visible attribution required"},
                        {"name":"Astrodienst","url":"https://www.astro.com/","role":"editorial reference only; no automated extraction"},
                        {"name":"AstroStyle","url":"https://astrostyle.com/","role":"editorial reference only; no automated extraction"}]}
    if len(edition["sky_summary"])<30:
        raise RuntimeError("Sky summary is too short")

    # Publish a complete Spanish companion edition with the same source date.
    # If translation fails validation, do not replace the previous public edition.
    source_events = events.get("events", []) if isinstance(events, dict) else (events if isinstance(events, list) else [])
    translation_prompt = """Translate the following original 423.news Seraphina horoscope edition into natural, polished Latin American Spanish. Preserve meaning, tone, sign distinctions, and the exact factual content. Do not add predictions, planetary placements, aspects, or advice. Translate the sky summary, all 12 sign headlines and all love/career/money/wellness/focus readings, plus the upcoming sky-event headlines and descriptions. Preserve event dates and times exactly. Return ONLY valid JSON with this shape:
{"sky_summary":"...","events":[{"date":"same date","headline":"Spanish headline","short":"Spanish description"}],"signs":{"aries":{"headline":"...","love":"...","career":"...","money":"...","wellness":"...","focus":"..."}, ... all 12 sign keys ...}}
All 12 sign keys and all six fields per sign are required. Do not translate zodiac keys or event date values. Use inclusive, neutral Spanish for a broad US Hispanic audience. Keep astrology framed as reflection and entertainment.
SOURCE EDITION JSON:
""" + json.dumps({"sky_summary":edition["sky_summary"],"events":source_events[:8],"signs":edition["signs"]},ensure_ascii=False)
    spanish = gemini(translation_prompt)
    if not isinstance(spanish,dict) or not isinstance(spanish.get("signs"),dict) or not isinstance(spanish.get("events"),list):
        raise RuntimeError("Spanish translation returned an invalid edition")
    for sign in SIGNS:
        translated = spanish["signs"].get(sign)
        if not isinstance(translated,dict):
            raise RuntimeError("Spanish translation is missing sign: " + sign)
        for field in required:
            value = translated.get(field)
            if not isinstance(value,str) or not value.strip():
                raise RuntimeError("Spanish translation is incomplete: " + sign + "." + field)
    if not isinstance(spanish.get("sky_summary"),str) or len(spanish["sky_summary"].strip())<30:
        raise RuntimeError("Spanish sky summary is missing or too short")
    for event in spanish["events"]:
        if not isinstance(event,dict) or not isinstance(event.get("date"),str) or not isinstance(event.get("headline"),str) or not isinstance(event.get("short"),str):
            raise RuntimeError("Spanish sky-event translation is incomplete")
    if source_events and not spanish["events"]:
        raise RuntimeError("Spanish sky-event translations are missing")
    edition["translations"] = {"es": spanish}
    target=Path("horoscopes/daily.json")
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_text(json.dumps(edition,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    # Embed the same validated edition in the page so readings do not depend on a second asset request.
    page=Path("horoscopes.html")
    page_html=page.read_text(encoding="utf-8")
    marker_start='<script id="seraphina-daily-edition" type="application/json">'
    marker_end='</script>'
    if marker_start not in page_html:
        raise RuntimeError("Horoscopes page is missing its embedded-edition marker")
    before, remainder=page_html.split(marker_start,1)
    if marker_end not in remainder:
        raise RuntimeError("Horoscopes page embedded-edition marker is incomplete")
    _, after=remainder.split(marker_end,1)
    safe_json=json.dumps(edition,ensure_ascii=False,separators=(",",":")).replace("<", "\\u003c")
    page.write_text(before+marker_start+safe_json+marker_end+after,encoding="utf-8")
    print(f"Generated Seraphina's Horoscopes for {date}: all 12 signs validated and embedded in the page.")

if __name__=="__main__":
    main()
