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
    body = {"contents":[{"parts":[{"text":prompt}]}],
            "generationConfig":{"temperature":0.8,"responseMimeType":"application/json"}}
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type":"application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=90) as response:
        payload = json.loads(response.read().decode())
    text = "".join(part.get("text","") for part in payload["candidates"][0]["content"]["parts"])
    return json.loads(text)

def main():
    now = datetime.now(ZoneInfo("America/New_York"))
    date = now.date().isoformat()
    # CosmyDay explicitly permits commercial use with visible attribution.
    daily = get_json(BASE + "/content/daily")
    transit = get_json(BASE + "/content/transit")
    events = get_json(BASE + "/events/upcoming?days=3&min_importance=40")
    research = {"date":date,"daily_reference":daily,"transit_reference":transit,"upcoming_sky_events":events}
    prompt = """Claudia Green is the research and production assistant for 423.news. The in-house psychic and horoscope personality presenting the readings is Seraphina. Write the complete original daily horoscope edition in Seraphina's warm, perceptive, engaging voice. Claudia gathers and verifies the supplied astrology material; Seraphina is the named host and personality. Do not claim supernatural certainty or guaranteed predictions.
Use the supplied astrology material only as research context. Do not copy sentences, distinctive phrasing, or structure from Astrodienst, AstroStyle, or any reference horoscope. Synthesize the broad themes with the transit and sky-event data, and write fresh, useful interpretations for each zodiac sign.
Return ONLY JSON with this exact shape:
{"sky_summary":"2-4 sentences describing verified sky activity and its astrology symbolism","signs":{"aries":{"headline":"short original theme","love":"2-3 sentences","career":"2-3 sentences","money":"2-3 sentences","wellness":"2-3 sentences","focus":"2-5 words"}, ... all 12 signs ...}}
All 12 sign keys are required. Avoid deterministic predictions, medical claims, guaranteed outcomes, and specific financial instructions. Money readings should be reflective, not investment advice. Never invent planetary positions or aspects not supported by the supplied data. If the data does not support a specific claim, describe it as a general reflective theme. Keep each sign distinct; do not recycle the same advice. Use warm, grounded, engaging language for a general US audience. The date is """ + date + ".\nASTROLOGY RESEARCH JSON:\n" + json.dumps(research, ensure_ascii=False)[:50000]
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
    target=Path("horoscopes/daily.json")
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_text(json.dumps(edition,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(f"Generated Seraphina's Horoscopes for {date}: all 12 signs validated.")

if __name__=="__main__":
    main()
