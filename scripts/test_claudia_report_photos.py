import json
import unittest
from unittest import mock

from scripts import claudia_report_photos as photos
from scripts.claudia_discovery import parse_feature_image_details

REPORT = {"id": "auto-1", "headline": "Holiday events", "sources": [
    {"url": "https://example.com/a", "label": "Example News - Holiday events"}]}


class ReportPhotoTests(unittest.TestCase):
    def test_saves_the_publisher_photo_with_credit(self):
        calls = []
        def api(base, key, path, method="GET", body=None, prefer=None):
            calls.append((method, path, body))
            return 200, json.dumps([REPORT])
        with mock.patch.object(photos, "api", api), \
             mock.patch.object(photos, "robots_allowed", return_value=True), \
             mock.patch.object(photos, "fetch_feature_image_details", return_value={"image_url": "https://example.com/p.jpg"}), \
             mock.patch.object(photos, "validate_image_url", side_effect=lambda u, timeout=8: u):
            self.assertEqual(photos.fill_report_photos("https://db", "k"), 1)
        saved = json.loads(calls[-1][2])
        self.assertEqual(saved["image_url"], "https://example.com/p.jpg")
        self.assertEqual(saved["image_credit"], "Photo via Example News")

    def test_blocked_site_is_left_alone(self):
        with mock.patch.object(photos, "robots_allowed", return_value=False), \
             mock.patch.object(photos, "fetch_feature_image_details") as fetch:
            self.assertIsNone(photos.original_photo(REPORT))
            fetch.assert_not_called()

    def test_reporter_headshot_and_site_logo_are_never_the_story_photo(self):
        html = ('<meta property="og:image" content="https://x.com/content/tncms/custom/image/logo.png">'
                '<script type="application/ld+json">{"@type":"NewsArticle",'
                '"author":{"@type":"Person","image":{"@type":"ImageObject","url":"https://x.com/reporter.jpg"}},'
                '"image":"https://x.com/story.jpg"}</script>')
        found = parse_feature_image_details(html, "https://x.com/a")
        self.assertEqual(found["image_url"], "https://x.com/story.jpg")


if __name__ == "__main__":
    unittest.main()
