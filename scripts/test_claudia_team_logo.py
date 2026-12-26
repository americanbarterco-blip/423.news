import io
import json
import unittest
from unittest.mock import patch
from scripts import claudia_team_logo as logos


def reply(title, image):
    return io.BytesIO(json.dumps({"query": {"pages": {"1": {"index": 1, "title": title, "pageimage": image,
                                                             "thumbnail": {"source": "https://img.example/a-logo.png"}}}}}).encode())


class TeamLogoTests(unittest.TestCase):
    def test_accepts_only_a_logo_from_the_matching_team_page(self):
        for title, image, ok in (("Cleveland Blue Raiders", "Raiders_logo.svg", True),
                                 ("Las Vegas Raiders", "Raiders_logo.svg", False),
                                 ("Cleveland Blue Raiders", "Stadium.jpg", False)):
            with patch("urllib.request.urlopen", return_value=reply(title, image)):
                self.assertEqual(bool(logos.wikipedia_logo("Cleveland Blue Raiders")), ok)

    def test_reuses_the_logo_she_already_learned(self):
        def api(base, key, path):
            return 200, json.dumps([{"image_url": "https://img.example/known-logo.png"}])
        with patch("urllib.request.urlopen") as opened:
            found = logos.find_team_logo(api, lambda messages: {"team": "Chattanooga Mocs"}, "b", "k", "Mocs win", "")
        self.assertEqual(found["url"], "https://img.example/known-logo.png")
        opened.assert_not_called()
