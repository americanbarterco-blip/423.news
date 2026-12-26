#!/usr/bin/env python3
"""Draws the tape, chalk line and 423.news logo onto Claudia's generated backgrounds."""
from __future__ import annotations
import io
import os
import re
import zlib

LOGO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icon-512.png")
W, H = 1280, 720

CRASH = re.compile(r"\b(?:crash\w*|collision|wreck\w*|rollover|hit[- ]and[- ]run)\b", re.I)
CRIME = re.compile(r"\b(?:crime\w*|police|sheriff|deput\w+|arrest\w*|charged|suspect\w*|homicide|murder\w*|shoot\w*|shot|stabb\w+|"
                   r"assault\w*|abuse\w*|robber\w+|burglar\w+|theft|indict\w+|sentenc\w+|pursuit)\b", re.I)
DEATH = re.compile(r"\b(?:dead|death\w*|die[sd]?|dying|kill\w*|fatal\w*|deadly|remains|drown\w*|suicide|overdose)\b", re.I)

BACKGROUNDS = {
    "crash": "an empty sedan with a crumpled front bumper stopped on a quiet road, the car fills the middle of the frame",
    "crime": "a quiet empty street at night lit by soft red and blue light, wet pavement",
    "death": "an empty stretch of dark asphalt road seen from a high angle, soft evening light",
}


def scene_kind(text):
    """Crash pictures win over crime, and crime over death. Anything else gets no overlay."""
    for kind, pattern in (("crash", CRASH), ("crime", CRIME), ("death", DEATH)):
        if pattern.search(str(text or "")):
            return kind
    return None


def _chalk(draw):
    """A simple chalk outline of a figure, drawn as a line only."""
    points = [(600, 150), (680, 150), (700, 215), (670, 255), (760, 275), (875, 215), (900, 250), (775, 345), (715, 340),
              (720, 430), (815, 565), (770, 595), (645, 470), (545, 600), (495, 575), (570, 430), (565, 340), (470, 390),
              (395, 330), (425, 300), (490, 335), (540, 270), (610, 255), (580, 215)]
    draw.line(points + points[:2], fill=(238, 238, 232), width=9, joint="curve")


def _tape(image, angle, center_y, height):
    from PIL import Image, ImageDraw, ImageFont
    band = Image.new("RGBA", (W * 2, height), (250, 204, 21, 255))
    draw = ImageDraw.Draw(band)
    try:
        font = ImageFont.truetype("DejaVuSans-Bold.ttf", int(height * 0.55))
    except OSError:
        font = ImageFont.load_default()
    for x in range(30, W * 2, int(height * 5.2)):
        draw.text((x, height / 2), "CAUTION", font=font, fill=(17, 17, 17), anchor="lm")
    band = band.rotate(angle, expand=True, resample=Image.BICUBIC)
    image.paste(band, ((W - band.width) // 2, center_y - band.height // 2), band)


def compose(background, kind, seed=""):
    """Return JPEG bytes: background, then the story element, then tape in front of it."""
    from PIL import Image, ImageDraw, ImageOps
    image = ImageOps.fit(Image.open(io.BytesIO(background)).convert("RGB"), (W, H))
    if kind == "death":
        _chalk(ImageDraw.Draw(image))
    if kind == "crime":
        logo = Image.open(LOGO).convert("RGBA").resize((360, 360))
        image.paste(logo, ((W - 360) // 2, 150), logo)
    pick = zlib.crc32(str(seed).encode("utf-8"))
    tilt = (pick % 9) - 4
    _tape(image, tilt, 530 + pick % 60, 80)
    if pick % 2:
        _tape(image, -tilt - 6, 650, 64)
    out = io.BytesIO()
    image.save(out, "JPEG", quality=88)
    return out.getvalue()
