#!/usr/bin/env python3
"""Prepare restored coin machines for the shared ad and Pocket Wallet system."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent / "arcade" / "games"
FILES = [
    "game-mr-green.html",
    "game-trumps-quarters.html",
    "game-quarter-shoveler.html",
    "game-atv-deer-dodge.html",
    "game-apex-society-hunt.html",
]


def read(name):
    p = ROOT / name
    if not p.is_file() or p.stat().st_size == 0:
        raise SystemExit(f"Missing staged game: {p}")
    return p.read_text(encoding="utf-8")


def write(name, source):
    if 'arcade-pocket-bridge.js' not in source:
        source = re.sub(
            r'</body>',
            '<script src="/arcade-pocket-bridge.js"></script>\n</body>',
            source,
            count=1,
            flags=re.I,
        )
    (ROOT / name).write_text(source, encoding="utf-8")


def remove_purchase_buttons(source):
    source, n = re.subn(
        r'<button\b[^>]*data-buy=["\']p[15]["\'][^>]*>.*?</button>',
        "", source, flags=re.I | re.S,
    )
    if n < 2:
        raise SystemExit(f"Expected at least two purchase buttons, removed {n}")
    return source



def clarify_winnings(source):
    source = source.replace("Add funds", "Use winnings")
    source = source.replace(">+ $1</button>", ">Move $1</button>")
    source = source.replace(">+ $5</button>", ">Move $5</button>")
    source = source.replace(">All</button>", ">Move all</button>")
    source = source.replace("after funds are added", "after winnings are moved into play")
    source = source.replace("after funds added", "after winnings are moved into play")
    return source


def patch_coin_pusher(name):
    s = clarify_winnings(read(name))
    s = remove_purchase_buttons(s)
    s = s.replace(
        "when they run out, buy more or watch an ad.",
        "when they run out, watch a rewarded ad to add bonus coins to Pocket.",
    )
    s = s.replace('aria-label="Add funds"', 'aria-label="Use winnings"')
    s = s.replace('<h2>Add funds</h2>', '<h2>Use winnings</h2>')
    s = s.replace(
        "const BDFM_TEST = false;           // true = Buy/Ad buttons grant coins directly (testing only)",
        "const BDFM_TEST = false;           // production rewards are granted only after a rewarded ad completes",
    )
    s = re.sub(r"const PACKS = \{ p1: 200, p5: 600 \};[^\n]*\n", "", s)
    pattern = r"function bdfmRequest\(kind\) \{\s*if \(BDFM_TEST\) \{ bdfmGrant\(kind === 'ad' \? AD_COINS : PACKS\[kind\]\); return; \}\s*try \{ parent\.postMessage\(\{ bdfm: kind \}, '\*'\); \} catch \(e\) \{\}\s*\}"
    replacement = "function bdfmRequest(kind) {\n  if (kind !== 'ad') return; // coin purchases are disabled; only rewarded ads may refill the wallet\n  if (BDFM_TEST) { window.ArcadePocket.depositBonus(AD_COINS); return; }\n  try { parent.postMessage({ bdfm: 'ad' }, '*'); } catch (e) {}\n}"
    s, count = re.subn(pattern, replacement, s, count=1)
    if count != 1:
        raise SystemExit(f"Could not enforce ad-only requests in {name}")
    write(name, s)


def patch_shooting_game(name):
    s = clarify_winnings(read(name))
    old = "['p1|Buy $1 \\u00B7 200 coins','p5|Buy $5 \\u00B7 600 coins','ad|Watch ad \\u00B7 +50 coins']"
    if old not in s:
        raise SystemExit(f"Could not locate coin offer list in {name}")
    s = s.replace(old, "['ad|Watch ad \\u00B7 +50 Pocket coins']", 1)
    s = re.sub(r"const BDFM_PACKS = \{ p1: 200, p5: 600 \};\s*", "", s)
    pattern = r"function bdfmRequest\(kind\) \{\s*if \(BDFM_TEST\) \{ bdfmGrant\(kind === 'ad' \? AD_COINS : BDFM_PACKS\[kind\]\); return; \}\s*try \{ parent\.postMessage\(\{ bdfm: kind \}, '\*'\); \} catch \(e\) \{\}\s*\}"
    replacement = "function bdfmRequest(kind) {\n    if (kind !== 'ad') return; // purchases are disabled\n    if (BDFM_TEST) { bdfmGrant(AD_COINS); return; }\n    try { parent.postMessage({ bdfm: 'ad' }, '*'); } catch (e) {}\n  }"
    s, count = re.subn(pattern, replacement, s, count=1)
    if count != 1:
        raise SystemExit(f"Could not enforce ad-only requests in {name}")
    write(name, s)


def patch_mr_green():
    name = "game-mr-green.html"
    s = clarify_winnings(read(name))
    old = '<p id="bestLine">Best: $0.00</p>\n        <button id="again">Play again</button>'
    new = '<p id="bestLine">Best: $0.00</p>\n        <button id="watchAdBtn" class="fbtn">Watch ad · +50 coins</button>\n        <button id="again">Play again</button>'
    if old not in s:
        raise SystemExit("Could not locate Mr. Green out-of-coins panel")
    s = s.replace(old, new, 1)
    s = s.replace('aria-label="Add funds"', 'aria-label="Use winnings"')
    s = s.replace('<h2>Add funds</h2>', '<h2>Use winnings</h2>')
    s = s.replace('<span>Add funds</span>', '<span>Use winnings</span>')
    anchor = "againBtn.addEventListener('click', restart);"
    if anchor not in s:
        raise SystemExit("Could not locate Mr. Green restart handler")
    s = s.replace(
        anchor,
        anchor + "\ndocument.getElementById('watchAdBtn').addEventListener('click', () => { try { parent.postMessage({ bdfm: 'ad' }, '*'); } catch (e) {} });",
        1,
    )
    s = s.replace(
        "// Coins bought with a card or redeemed with a promo code reach the game here, handed over by the Big D hub as quarters in play.",
        "// Rewarded-ad bonuses are deposited into the shared Pocket balance, never directly into machine play.",
    )
    write(name, s)


for filename in FILES:
    if filename in ("game-trumps-quarters.html", "game-quarter-shoveler.html"):
        patch_coin_pusher(filename)
    elif filename in ("game-atv-deer-dodge.html", "game-apex-society-hunt.html"):
        patch_shooting_game(filename)
patch_mr_green()

for filename in FILES:
    s = read(filename)
    if re.search(r'data-buy=["\']p[15]["\']|Buy \$[15]', s, re.I):
        raise SystemExit(f"Purchase UI remains in {filename}")
    if filename != "game-mr-green.html" and "Watch ad" not in s and "WATCH AD" not in s:
        raise SystemExit(f"Rewarded-ad option missing from {filename}")
print("Prepared five Arcade games: purchases removed; ad bonuses route to shared Pocket.")
