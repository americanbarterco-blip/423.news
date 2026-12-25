#!/usr/bin/env python3
"""One-time audit of published Claudia library artwork against exact story matches."""
from __future__ import annotations
import concurrent.futures
import json
import os
import re
import urllib.parse

try:
    from scripts.claudia_draft_writer import api
    from scripts.claudia_image_library import image_caption, match_library_image
except ModuleNotFoundError:
    # Direct execution as "python scripts/claudia_image_reconcile.py"
    from claudia_draft_writer import api
    from claudia_image_library import image_caption, match_library_image


def image_reconciliation_action(current_url, matched):
    if not matched:
        return "remove"
    return "keep" if matched.get("url") == current_url else "replace"


def clean_image_metadata(body):
    text = str(body or "")
    patterns = [
        r"\n\n\*Image/source attribution:[^\n]*\*",
        r"\n\n\*Image license / rights basis:[^\n]*\*",
        r"\n\n\*Illustrative image[^\n]*\*",
        r"\n\n\*Image note:[^\n]*\*",
        r"\n\n\*Image:[^\n]*\*",
        r"\n\n<!--\s*CLAUDIA_IMAGE_ALT:[\s\S]*?-->",
    ]
    for pattern in patterns:
        text = re.sub(pattern, "", text, flags=re.I)
    return text.rstrip()


def reconcile_posts(base, key):
    query = ("rest/v1/news_posts?select=id,slug,title,body,section,topic,image_url"
             "&status=eq.published&slug=like.claudia-auto-*&image_url=like.*claudia-editorial-library*&limit=1000")
    _, raw = api(base, key, query)
    posts = json.loads(raw or "[]")
    if not isinstance(posts, list):
        raise RuntimeError("Published image query did not return a list")

    changes = []
    for post in posts:
        slug = str(post.get("slug") or "")
        if not slug.startswith("claudia-auto-"):
            continue
        lead_id = slug.split("claudia-auto-", 1)[1] if "claudia-auto-" in slug else str(post.get("id") or "")
        body = str(post.get("body") or "")
        lead = {
            "id": lead_id,
            "title": str(post.get("title") or ""),
            "summary": re.sub(r"\s+", " ", body.split("\n\n", 1)[0])[:900],
        }
        classification = {
            "section": str(post.get("section") or "news"),
            "topic": str(post.get("topic") or "general"),
        }
        matched = match_library_image(lead, classification, body, base)
        action = image_reconciliation_action(post.get("image_url"), matched)
        if action == "keep":
            continue

        cleaned = clean_image_metadata(body)
        if action == "remove":
            new_url = None
            note = "*Image note: No licensed, story-specific image matched this report. No unrelated artwork is used.*"
        else:
            new_url = matched["url"]
            note = "*" + image_caption(matched["category"]) + "*"
            note += "\n\n<!-- CLAUDIA_IMAGE_ALT: " + lead["title"].replace("-->", "")[:400] + " — illustrative editorial artwork -->"
        new_body = cleaned + "\n\n" + note
        changes.append({
            "id": post["id"], "title": post.get("title") or "",
            "old_url": post.get("image_url"), "new_url": new_url,
            "body": new_body, "action": action,
        })

    def apply(change):
        payload = {"image_url": change["new_url"], "body": change["body"]}
        path = "rest/v1/news_posts?id=eq." + urllib.parse.quote(str(change["id"]), safe="")
        api(base, key, path, "PATCH", json.dumps(payload).encode("utf-8"), "return=minimal")
        return change["action"]

    counts = {"kept": len(posts) - len(changes), "replaced": 0, "removed": 0, "failed": 0}
    if os.getenv("CLAUDIA_IMAGE_RECONCILE_APPLY", "").strip().lower() not in {"1", "true", "yes"}:
        for change in changes:
            print("DRY RUN", change["action"], change["title"])
        counts["replaced"] = sum(1 for c in changes if c["action"] == "replace")
        counts["removed"] = sum(1 for c in changes if c["action"] == "remove")
        print("Image reconciliation dry run:", json.dumps(counts, sort_keys=True))
        return counts

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        futures = {pool.submit(apply, change): change for change in changes}
        for future in concurrent.futures.as_completed(futures):
            change = futures[future]
            try:
                action = future.result()
                counts[action + "d" if action == "remove" else action + "d"] += 1
                print("Image reconciliation", action, change["title"])
            except Exception as exc:
                counts["failed"] += 1
                print("Image reconciliation failed", change["title"], type(exc).__name__, str(exc)[:200])
    print("Image reconciliation complete:", json.dumps(counts, sort_keys=True))
    return counts


def main():
    base = os.getenv("SUPABASE_URL", "").strip()
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not base or not key:
        raise SystemExit("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
    reconcile_posts(base, key)


if __name__ == "__main__":
    main()
