#!/usr/bin/env python3
"""Image tools for Claudia: download a source image, copy it into 423.news storage, or capture it
from the rendered article page with a headless browser.

Order used by the writer: download -> (blocked or unusable) capture -> re-host. Every tool refuses
non-public targets (loopback, private ranges, credentials in the URL) and checks that what came
back is really a raster image of usable size.
"""
from __future__ import annotations
import hashlib, io, json, os, re, tempfile, urllib.error, urllib.parse, urllib.request

try:
    from claudia_discovery import public_https_url
except ModuleNotFoundError:
    from scripts.claudia_discovery import public_https_url

BUCKET = os.getenv("CLAUDIA_SOURCE_IMAGE_BUCKET", "claudia-source-images")
MAX_BYTES = 12 * 1024 * 1024
MIN_WIDTH = 400
UA = "Mozilla/5.0 (compatible; 423.news-Claudia/1.0; +https://423.news/)"
EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}


def sniff_type(data):
    """Return the real image MIME type from magic bytes, or None."""
    if data[:3] == b"\xff\xd8\xff": return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n": return "image/png"
    if data[:6] in (b"GIF87a", b"GIF89a"): return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP": return "image/webp"
    return None


def image_size(data):
    """(width, height) via Pillow when available, else None."""
    try:
        from PIL import Image
        with Image.open(io.BytesIO(data)) as img:
            return img.size
    except Exception:
        return None


class _PublicRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not public_https_url(urllib.parse.urljoin(req.full_url, newurl)):
            raise urllib.error.URLError("redirect to a non-public target was blocked")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def download_image(url, referer=None, min_width=MIN_WIDTH):
    """Download an image. Returns (bytes, mime_type) or raises ValueError / URLError."""
    if not public_https_url(url):
        raise ValueError("image URL is not a public https address")
    headers = {"User-Agent": UA, "Accept": "image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.9,*/*;q=0.1"}
    if referer: headers["Referer"] = referer  # many publishers only serve their images with a same-site referer
    opener = urllib.request.build_opener(_PublicRedirects)
    with opener.open(urllib.request.Request(url, headers=headers), timeout=25) as response:
        data = response.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("image is larger than %d MB" % (MAX_BYTES // (1024 * 1024)))
    mime = sniff_type(data)
    if not mime:
        raise ValueError("response is not a JPEG, PNG, WebP or GIF image")
    size = image_size(data)
    if size and size[0] < min_width:
        raise ValueError("image is only %spx wide (minimum %s)" % (size[0], min_width))
    return data, mime


def capture_lead_image(page_url, image_url=None, min_width=MIN_WIDTH):
    """Render the article page in headless Chromium and screenshot its lead image.

    Finds the <img> that matches image_url (by file name) or, failing that, the largest image on the
    page; if there is none, captures the top of the page. Returns (png_bytes, "image/png") or None when
    Playwright is not installed or nothing could be captured.
    """
    if not public_https_url(page_url):
        return None
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("Playwright is not installed; page capture unavailable.")
        return None
    tail = urllib.parse.urlsplit(image_url or "").path.rsplit("/", 1)[-1] if image_url else ""
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                page = browser.new_page(viewport={"width": 1280, "height": 900}, user_agent=UA)
                page.goto(page_url, wait_until="load", timeout=30000)
                page.wait_for_timeout(1500)
                handle = None
                if tail:
                    safe = tail.replace("\\", "\\\\").replace('"', '\\"')
                    loc = page.locator('img[src*="%s"], img[srcset*="%s"], img[data-src*="%s"]' % (safe, safe, safe)).first
                    if loc.count():
                        handle = loc.element_handle()
                if handle is None:
                    handle = page.evaluate_handle(
                        "(min)=>{let best=null,area=0;for(const i of document.images){const r=i.getBoundingClientRect();"
                        "const a=r.width*r.height;if(r.width>=min&&a>area&&getComputedStyle(i).visibility!=='hidden'){best=i;area=a;}}return best;}",
                        min_width).as_element()
                if handle is not None:
                    handle.scroll_into_view_if_needed()
                    data = handle.screenshot(type="png")
                else:
                    data = page.screenshot(type="png", clip={"x": 0, "y": 0, "width": 1280, "height": 720})
            finally:
                browser.close()
    except Exception as exc:
        print("Page capture failed for %s: %s: %s" % (page_url, type(exc).__name__, str(exc)[:200]))
        return None
    size = image_size(data)
    if size and size[0] < min_width:
        return None
    return data, "image/png"


def _storage_request(base, key, method, path, data=None, content_type="application/json", extra=None):
    headers = {"apikey": key, "Authorization": "Bearer " + key, "Content-Type": content_type}
    headers.update(extra or {})
    request = urllib.request.Request(base.rstrip("/") + path, data=data, headers=headers, method=method)
    with urllib.request.urlopen(request, timeout=40) as response:
        return response.status, response.read().decode("utf-8", "replace")


def ensure_bucket(base, key):
    try:
        _storage_request(base, key, "POST", "/storage/v1/bucket", json.dumps({"id": BUCKET, "name": BUCKET, "public": True}).encode())
    except urllib.error.HTTPError as exc:
        if exc.code not in (400, 409):  # already exists
            raise


def rehost_image(base, key, lead_id, data, mime):
    """Copy image bytes into the public 423.news storage bucket and return the public URL."""
    ext = EXT.get(mime, "jpg")
    name = "%s/%s.%s" % (urllib.parse.quote(str(lead_id), safe=""), hashlib.sha256(data).hexdigest()[:16], ext)
    path = "/storage/v1/object/%s/%s" % (BUCKET, name)
    upload = {"x-upsert": "true"}
    try:
        _storage_request(base, key, "POST", path, data, mime, upload)
    except urllib.error.HTTPError as exc:
        if exc.code not in (400, 404):
            raise
        ensure_bucket(base, key)
        _storage_request(base, key, "POST", path, data, mime, upload)
    return base.rstrip("/") + "/storage/v1/object/public/%s/%s" % (BUCKET, name)


def acquire_and_copy(base, key, lead_id, image_url, page_url=None, capture=True):
    """Get the story's original image into 423.news storage.

    Tries a direct download first (with the article as referer), then a headless-browser capture of
    the page. Returns {"url", "method"} or None.
    """
    data = mime = None
    method = ""
    if image_url:
        try:
            data, mime = download_image(image_url, referer=page_url)
            method = "downloaded"
        except Exception as exc:
            print("Direct image download failed (%s: %s); trying page capture." % (type(exc).__name__, str(exc)[:160]))
    if data is None and page_url and capture:
        captured = capture_lead_image(page_url, image_url)
        if captured:
            data, mime = captured
            method = "captured"
    if data is None:
        return None
    return {"url": rehost_image(base, key, lead_id, data, mime), "method": method}