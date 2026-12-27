#!/usr/bin/env python3
"""Give each wire report the original photo from the article it cites."""
from __future__ import annotations
import concurrent.futures
import json
import os
import urllib.parse

try:
    from scripts.claudia_draft_writer import api, validate_image_url
    from scripts.claudia_discovery import fetch_feature_image_details, robots_allowed
    from scripts.claudia_article_fetch import resolve_source_page
except ModuleNotFoundError:
    from claudia_draft_writer import api, validate_image_url
    from claudia_discovery import fetch_feature_image_details, robots_allowed
    from claudia_article_fetch import resolve_source_page

LIMIT = 200


def original_photo(report):
    """Return the columns to save, or None. Sites that block automated access are left alone."""
    sources = [s for s in (report.get("sources") or []) if isinstance(s, dict) and s.get("url")]
    if not sources:
        return None
    page = resolve_source_page({"url": sources[0]["url"]}, sources[1:])
    if not page or not robots_allowed(page):
        return None
    details = fetch_feature_image_details(page) or {}
    candidate = str(details.get("image_url") or "").strip()
    if not candidate or not robots_allowed(candidate):
        return None
    image = validate_image_url(candidate, timeout=8)
    if not image:
        return None
    outlet = str(sources[0].get("label") or "").split(" - ")[0].strip() or urllib.parse.urlsplit(page).netloc
    credit = str(details.get("credit") or "").strip() or "Photo via " + outlet
    return {"image_url": image, "image_source": page, "image_credit": credit[:300],
            "image_alt": str(report.get("headline") or "")[:300]}


def fill_report_photos(base, key, limit=LIMIT):
    _, raw = api(base, key, "rest/v1/news_reports?select=id,headline,sources&published=eq.true"
                            "&image_url=is.null&order=ts.desc&limit=%d" % limit)
    reports = json.loads(raw or "[]")

    def fill(report):
        try:
            photo = original_photo(report)
            if not photo:
                return 0
            path = "rest/v1/news_reports?id=eq." + urllib.parse.quote(str(report["id"]), safe="")
            api(base, key, path, "PATCH", json.dumps(photo).encode("utf-8"), "return=minimal")
            return 1
        except Exception as error:  # one bad page must not stop the others
            print("No photo for", str(report.get("headline"))[:80], "-", type(error).__name__)
            return 0

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        added = sum(pool.map(fill, reports))
    print("Report photos: %d of %d filled" % (added, len(reports)))
    return added


if __name__ == "__main__":
    base = os.getenv("SUPABASE_URL", "").strip()
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not base or not key:
        raise SystemExit("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
    fill_report_photos(base, key)
