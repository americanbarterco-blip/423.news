import unittest
from unittest.mock import patch
from scripts.claudia_image_library import category_for, select_library_image, image_caption

class ClaudiaImageLibraryTests(unittest.TestCase):
    def test_category_routing(self):
        self.assertEqual(category_for({"title":"Police investigate theft"}, {"section":"news"}), "law")
        self.assertEqual(category_for({"title":"Severe thunderstorm warning"}, {"section":"news"}), "weather")
        self.assertEqual(category_for({"title":"Friday football final"}, {"section":"sports"}), "sports")
        self.assertEqual(category_for({"title":"Restaurant opens downtown"}, {"section":"news"}), "food")
        self.assertEqual(category_for({"title":"Highway crash closes lanes"}, {"section":"news"}), "transportation")

    def test_no_url_until_storage_configured(self):
        self.assertIsNone(select_library_image({"id":"lead-1","title":"Police report"}, {"section":"news"}, ""))

    @patch('scripts.claudia_image_library.urllib.request.urlopen')
    def test_deterministic_public_url_and_caption(self, mock_urlopen):
        mock_urlopen.return_value.__enter__.return_value.status = 200
        lead={"id":"lead-123","title":"Police report"}
        result=select_library_image(lead,{"section":"news"},"https://example.supabase.co")
        self.assertIn("/storage/v1/object/public/claudia-editorial-library/law/",result)
        self.assertEqual(result,select_library_image(lead,{"section":"news"},"https://example.supabase.co"))
        self.assertIn("Illustrative image",image_caption("law"))

if __name__ == "__main__": unittest.main()
