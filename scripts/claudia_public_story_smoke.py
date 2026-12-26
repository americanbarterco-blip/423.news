#!/usr/bin/env python3
"""Verify that published Claudia stories render through the public Cloudflare Worker."""
from __future__ import annotations
import html
import os
import re
import urllib.parse
import urllib.request

try:
    from scripts.claudia_draft_writer import api
except ModuleNotFoundError:
    from claudia_draft_writer import api


def source_urls(body):
    return re.findall(r"\[[^\]]+\]\((https?://[^)]+)\)", str(body or ""))


def verify_story_html(post, document):
    page = html.unescape(str(document or ""))
    title = html.unescape(str(post.get("title") or "")).strip()
    if not title or title.lower() not in page.lower():
        return False, "published title is missing from server-rendered HTML"
    if "<h1" not in page.lower():
        return False, "server-rendered article heading is missing"
    urls = source_urls(post.get("body"))
    if not urls or not any(url in page for url in urls):
        return False, "article source links are missing from server-rendered HTML"
    image_url = str(post.get("image_url") or "").strip()
    if image_url:
        if "story-image" not in page or image_url not in page:
            return False, "database image is missing from server-rendered article HTML"
        if "/claudia-editorial-library/" in image_url and "illustrative image" not in page.lower():
            return False, "owned editorial artwork is not labelled illustrative"
    return True, "title, source link, and image rendering verified"


def fetch_public_story(post, site_url="https://423.news"):
    slug = urllib.parse.quote(str(post.get("slug") or ""), safe="")
    url = site_url.rstrip("/") + "/story.html?slug=" + slug
    request = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (compatible; 423NewsStoryVerifier/1.0)",
        "Accept": "text/html,application/xhtml+xml",
        "Referer": site_url.rstrip("/") + "/",
    })
    with urllib.request.urlopen(request, timeout=30) as response:
        status = getattr(response, "status", 200)
        document = response.read().decode("utf-8", "replace")
    if status != 200:
        raise RuntimeError(f"Public story endpoint returned HTTP {status}: {url}")
    ok, reason = verify_story_html(post, document)
    if not ok:
        raise RuntimeError(f"Public story verification failed for {post.get('slug')}: {reason}")
    print(f"PUBLIC STORY VERIFIED: {post.get('title')} | image={'yes' if post.get('image_url') else 'no'} | {url}")


def main():
    base = os.getenv("SUPABASE_URL", "").strip()
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    site = os.getenv("CLAUDIA_PUBLIC_SITE_URL", "https://423.news").strip()
    if not base or not key:
        raise SystemExit("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")

    latest_query = ("rest/v1/news_posts?select=slug,title,body,image_url,status,created_at"
                    "&status=eq.published&slug=like.claudia-auto-*&order=created_at.desc&limit=1")
    _, raw = api(base, key, latest_query)
    latest = __import__("json").loads(raw or "[]")
    if not latest:
        raise SystemExit("No published Claudia story is available for public-render verification")
    fetch_public_story(latest[0], site)

    image_query = ("rest/v1/news_posts?select=slug,title,body,image_url,status,created_at"
                   "&status=eq.published&slug=like.claudia-auto-*&image_url=not.is.null"
                   "&order=created_at.desc&limit=1")
    _, raw_image = api(base, key, image_query)
    with_image = __import__("json").loads(raw_image or "[]")
    if with_image:
        fetch_public_story(with_image[0], site)
    else:
        print("PUBLIC IMAGE STORY CHECK SKIPPED: no published Claudia story currently has an approved image")


if __name__ == "__main__":
    main()
