#!/usr/bin/env python3
"""Generate original, story-specific illustrative images through Cloudflare Workers AI.

Publisher imagery is selected first by the caller. This module is the next fallback:
it creates an explicitly illustrative image from the full story, validates the bytes,
and stores them in the existing public Supabase image bucket.
"""
from __future__ import annotations
import base64
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
import zlib

try:
    from claudia_image_tools import rehost_image, sniff_type, image_size
    from claudia_scene_overlay import BACKGROUNDS, compose, scene_kind
except ModuleNotFoundError:
    from scripts.claudia_image_tools import rehost_image, sniff_type, image_size
    from scripts.claudia_scene_overlay import BACKGROUNDS, compose, scene_kind

DEFAULT_MODEL = "@cf/black-forest-labs/flux-1-schnell"


# Image models draw whatever a prompt names, even after "no" or "avoid", so the prompt
# only ever describes what should be in the picture.
NO_GENERATION = re.compile(
    r"\b(?:dead|death\w*|die[sd]?|dying|kill\w*|fatal\w*|deadly|remains|body|bodies|homicide|murder\w*|shoot\w*|shot|stabb\w+|"
    r"assault\w*|abuse\w*|suicide|overdose|drown\w*|victim\w*|injur\w+|burned|crash\w*|collision|wreck|arrest\w*|charged|charges|suspect\w*)\b", re.I)


# Serious stories get a tape-only scene, varied per story so they do not all look alike.
TAPE_SETTINGS = ("a quiet residential street at dusk", "a rural two-lane road in morning fog", "a downtown sidewalk at night",
                 "a wooded roadside in autumn", "an empty parking lot after rain", "a country field at sunset",
                 "a brick alley in soft daylight", "a riverside path on an overcast day")
TAPE_ANGLES = ("close-up, tape crossing diagonally", "tape stretched straight across the frame", "two crossed strips of tape",
               "low angle, tape in sharp focus", "tape gently twisting in the wind")
SPORTS = (("football", "a football resting on the turf"), ("basketball", "a basketball on a hardwood court"),
          ("baseball", "a baseball on the infield dirt"), ("softball", "a softball on the infield dirt"),
          ("soccer", "a soccer ball on the pitch"), ("golf", "a golf ball on the green"))


def is_sports(classification):
    c = classification or {}
    return "sport" in (str(c.get("section")) + " " + str(c.get("topic"))).lower()


def build_image_prompt(lead, classification, body=""):
    """A short, positive visual brief built from the headline and summary."""
    title = " ".join(str((lead or {}).get("title") or "").split())[:220]
    summary = " ".join(str((lead or {}).get("summary") or "").split())[:400]
    text = (title + " " + summary).lower()
    if is_sports(classification):
        scene = next((look for word, look in SPORTS if word in text), "an empty playing field and grandstand")
        return "Realistic sports photograph, " + scene + ", stadium lights, shallow depth of field."
    kind = scene_kind(text)
    if kind:
        pick = zlib.crc32(title.encode("utf-8"))
        return ("Realistic photograph of " + BACKGROUNDS[kind] + ", " + TAPE_SETTINGS[pick % len(TAPE_SETTINGS)]
                + " in the distance, empty scene.")
    if NO_GENERATION.search(text):
        pick = zlib.crc32(title.encode("utf-8"))
        return ("Realistic photograph of plain solid yellow barrier tape, " + TAPE_ANGLES[pick % len(TAPE_ANGLES)]
                + ", " + TAPE_SETTINGS[pick // 7 % len(TAPE_SETTINGS)] + ", empty scene, blurred background.")
    return (
        "Calm, realistic editorial photograph for a local news story, natural daylight, one clear subject, "
        "everyday East Tennessee setting. Subject of the story: " + title + ". " + summary
    )[:900]


def generate_editorial_image(base, service_key, lead_id, lead, classification, body="",
                             account_id=None, api_token=None, model=None):
    """Generate and store a story-specific image. Returns metadata or None when not configured."""
    account_id = (account_id or os.getenv("CLOUDFLARE_ACCOUNT_ID", "")).strip()
    api_token = (api_token or os.getenv("CLOUDFLARE_API_TOKEN", "")).strip()
    model = (model or os.getenv("CLAUDIA_IMAGE_MODEL", DEFAULT_MODEL)).strip()
    if not account_id or not api_token:
        print("Cloudflare image generation skipped: account ID or API token is not configured.")
        return None
    if not base or not service_key:
        print("Cloudflare image generation skipped: Supabase storage credentials are missing.")
        return None
    prompt = build_image_prompt(lead, classification, body)
    endpoint = "https://api.cloudflare.com/client/v4/accounts/" + urllib.parse.quote(account_id, safe="") + "/ai/run/" + urllib.parse.quote(model, safe="/@-")
    request = urllib.request.Request(
        endpoint,
        data=json.dumps({"prompt": prompt, "steps": 4}).encode("utf-8"),
        headers={"Authorization": "Bearer " + api_token, "Content-Type": "application/json"},
        method="POST"
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:500]
        raise RuntimeError("Cloudflare image model returned HTTP %s: %s" % (exc.code, detail)) from exc
    result = payload.get("result") or payload
    encoded = result.get("image") if isinstance(result, dict) else None
    if not payload.get("success", True) or not isinstance(encoded, str) or not encoded:
        raise RuntimeError("Cloudflare image model returned no image bytes.")
    try:
        data = base64.b64decode(encoded, validate=True)
    except Exception as exc:
        raise ValueError("Cloudflare image response was not valid base64.") from exc
    mime = sniff_type(data)
    if mime not in ("image/jpeg", "image/png", "image/webp"):
        raise ValueError("Cloudflare image response was not a supported raster image.")
    dimensions = image_size(data)
    if dimensions and (dimensions[0] < 600 or dimensions[1] < 300):
        raise ValueError("Generated image dimensions are too small: %sx%s." % dimensions)
    kind = None if is_sports(classification) else scene_kind(
        str((lead or {}).get("title") or "") + " " + str((lead or {}).get("summary") or ""))
    if kind:
        data, mime = compose(data, kind, lead_id), "image/jpeg"
    public_url = rehost_image(base, service_key, str(lead_id) + "-ai", data, mime)
    title = " ".join(str((lead or {}).get("title") or "local news story").split())[:220]
    return {
        "url": public_url,
        "alt": "AI-generated illustrative image for: " + title,
        "mime_type": mime,
        "bytes": len(data),
        "model": model
    }
