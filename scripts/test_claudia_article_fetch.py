import base64, json, unittest
from unittest.mock import patch

from scripts import claudia_article_fetch as af

HTML = """<html><head><title>Site | Story</title>
<meta property="og:title" content="Fire damages Cleveland home">
<meta property="og:image" content="/img/lead.jpg">
<meta property="article:published_time" content="2026-12-19T05:00:00Z"></head><body>
<nav><p>Subscribe to our newsletter for the latest headlines every morning</p></nav>
<article>
<p>Cleveland firefighters were called to a home on Ocoee Street early Saturday after neighbors reported flames and smoke from the roof.</p>
<p>Crews from two stations arrived within minutes and kept the fire from spreading to nearby houses, the fire department said in a statement.</p>
<p>No one was hurt. The cause remains under investigation, and the department asked residents to check their smoke alarms this winter season.</p>
<p>Click here to read more: related stories</p>
<p>Officials said damage was limited to the attic and one upstairs room, and the family has been placed with relatives while repairs are made to the home.</p>
</article><footer><p>Copyright © All rights reserved by the publisher of this website today</p></footer>
</body></html>"""


class ArticleFetchTests(unittest.TestCase):
    def test_extracts_paragraphs_image_and_drops_boilerplate(self):
        a = af.parse_article_html(HTML, "https://www.example-tv.com/news/fire")
        self.assertIn("Cleveland firefighters were called", a["text"])
        self.assertIn("attic and one upstairs room", a["text"])
        self.assertNotIn("Subscribe", a["text"])
        self.assertNotIn("Copyright", a["text"])
        self.assertNotIn("Click here", a["text"])
        self.assertEqual(a["image_url"], "https://www.example-tv.com/img/lead.jpg")
        self.assertEqual(a["title"], "Fire damages Cleveland home")
        self.assertEqual(a["published"], "2026-12-19T05:00:00Z")
        self.assertFalse(a["thin"])

    def test_thin_page_is_flagged(self):
        a = af.parse_article_html("<html><body><article><p>Watch the video above for more.</p></article></body></html>", "https://x.example/a")
        self.assertTrue(a["thin"])

    def test_jsonld_article_body_used_when_markup_is_script_rendered(self):
        body = "Sheriff's deputies arrested a man Friday after a chase through Bradley County. " * 12
        ld = json.dumps({"@type": "NewsArticle", "headline": "Chase ends in arrest", "articleBody": body})
        a = af.parse_article_html('<html><head><script type="application/ld+json">%s</script></head><body><div id="app"></div></body></html>' % ld, "https://x.example/a")
        self.assertIn("Sheriff's deputies arrested", a["text"])
        self.assertFalse(a["thin"])

    def test_google_article_id_and_legacy_decode(self):
        url = "https://www.wrcbtv.com/news/local/story-123"
        raw = b'\x08\x13"' + bytes([len(url)]) + url.encode() + b"\xd2\x01\x00"
        article_id = base64.urlsafe_b64encode(raw).decode().rstrip("=")
        gnews = "https://news.google.com/rss/articles/" + article_id + "?oc=5"
        self.assertEqual(af.google_article_id(gnews), article_id)
        self.assertIsNone(af.google_article_id("https://www.wrcbtv.com/a"))
        with patch.object(af, "public_https_url", return_value=True):
            self.assertEqual(af.resolve_google_news_url(gnews), url)

    def test_resolve_source_page_prefers_publisher_url(self):
        with patch.object(af, "resolve_google_news_url", return_value="https://pub.example/real"):
            self.assertEqual(af.resolve_source_page({"url": "https://news.google.com/rss/articles/CBMiabc"}), "https://pub.example/real")
        with patch.object(af, "resolve_google_news_url", return_value=None):
            self.assertEqual(af.resolve_source_page({"url": "https://news.google.com/rss/articles/CBMiabc"}), "")
        self.assertEqual(af.resolve_source_page({"url": "https://pub.example/a"}), "https://pub.example/a")


if __name__ == "__main__":
    unittest.main()
