import json
from pathlib import Path
from urllib.parse import urlparse

root = Path(__file__).resolve().parents[1]
config = json.loads((root / "edition.config.json").read_text())
html = (root / "site" / "index.html").read_text()

assert config["edition_id"] == "808"
assert config["canonical_origin"] == "https://808.news"
assert config["locale"]["supported"] == ["en", "es"]
assert len(config["geography"]["coverage"]) >= 6
assert "https://808.news/" in html
assert 'rel="canonical"' in html
assert '"@type":"NewsMediaOrganization"' in html
assert "423.news" not in html
assert "423lang" not in html

for url in ["https://808.news/", "https://808.news/sitemap.xml"]:
    parsed = urlparse(url)
    assert parsed.hostname == "808.news"

print("808 edition configuration and starter homepage checks passed.")
