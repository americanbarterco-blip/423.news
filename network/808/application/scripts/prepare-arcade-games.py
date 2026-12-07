#!/usr/bin/env python3
"""Validate the checked-in Arcade pages before the production Worker deploy."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent
GAMES = [
    "arcade/games/chess.html",
    "arcade/games/chess-masterclass.html",
    "arcade/games/apex-society-wildlands.html",
    "arcade/games/game-mr-green.html",
    "arcade/games/game-trumps-quarters.html",
    "arcade/games/game-quarter-shoveler.html",
    "arcade/games/game-atv-deer-dodge.html",
    "arcade/games/game-apex-society-hunt.html",
]

for relative in GAMES:
    path = ROOT / relative
    if not path.is_file() or path.stat().st_size == 0:
        raise SystemExit(f"Missing or empty Arcade game: {relative}")
    source = path.read_text(encoding="utf-8")
    if "/arcade-session-bridge.js" not in source:
        raise SystemExit(f"Shared timed-session bridge missing from {relative}")
    if "423:arcade-pause" not in source or "423:arcade-resume" not in source:
        raise SystemExit(f"Pause/resume integration missing from {relative}")
    if not re.search(r"</body\s*>", source, re.I):
        raise SystemExit(f"Malformed HTML body closing tag in {relative}")

hub = (ROOT / "arcade/index.html").read_text(encoding="utf-8")
if "PLAY_SEQUENCE=[20,300,600,300,600,900],AD_SECONDS=20" not in hub.replace(" ", ""):
    raise SystemExit("Shared 20s / 5m / 10m / 5m / 10m / 15m play sequence with 20-second placeholder ads is missing from Arcade hub")
if "YOUR AD HERE" not in hub or "beginPlaceholderAd" not in hub:
    raise SystemExit("Temporary video-ad placeholder and automatic resume are missing from Arcade hub")
if not (ROOT / "arcade-session-bridge.js").is_file():
    raise SystemExit("Timed-session bridge is missing")

print(f"Validated {len(GAMES)} checked-in Arcade games and shared timed-play launcher.")
