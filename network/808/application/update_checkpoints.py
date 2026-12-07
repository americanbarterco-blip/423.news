"""808.news checkpoint updater intentionally disabled.

The copied 423.news updater sourced Tennessee-only checkpoint notices. Do not
publish those records for Hawaii. Re-enable only after a verified Hawaii source,
terms review, and independent tests exist.
"""
from pathlib import Path
import json

OUTPUT = Path(__file__).with_name("checkpoints.json")
OUTPUT.write_text(json.dumps({"updated": None, "checkpoints": []}, indent=2) + "\\n", encoding="utf-8")
print("808 Hawaii checkpoint feed is not configured; wrote an empty feed.")
