import json, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from scripts.claudia_image_library import category_for, select_library_image, image_caption

class ClaudiaImageLibraryTests(unittest.TestCase):
    def test_category_routing(self):
        self.assertEqual(category_for({"title":"Police investigate theft"}, {"section":"news"}), "law")
        self.assertEqual(category_for({"title":"Severe thunderstorm warning"}, {"section":"news"}), "weather")
        self.assertEqual(category_for({"title":"Friday football final"}, {"section":"sports"}), "sports")
        self.assertEqual(category_for({"title":"Restaurant opens downtown"}, {"section":"news"}), "food")
        self.assertEqual(category_for({"title":"Highway crash closes lanes"}, {"section":"news"}), "transportation")

    def test_missing_library_fails_open_without_image(self):
        with patch("scripts.claudia_image_library.LIBRARY_PATH", Path("/not-present/library.html")):
            self.assertIsNone(select_library_image({"id":"lead-1","title":"Police report"}, {"section":"news"}))

    def test_public_storage_url_selection_is_deterministic(self):
        records = [
            {"category":"law","filename":name,"data":"data:image/jpeg;base64,QUJD"}
            for name in ["set_b_police_cruiser_response.jpg","set_b_handcuffs_law_enforcement_symbol.jpg"]
        ]
        with tempfile.TemporaryDirectory() as td:
            library=Path(td)/"library.html"
            library.write_text('<script id="claudia-image-data" type="application/json">'+json.dumps(records)+'</script>')
            with patch("scripts.claudia_image_library.LIBRARY_PATH", library):
                lead={"id":"lead-123","title":"Police report"}
                result=select_library_image(lead,{"section":"news"},"https://project.supabase.co")
                self.assertTrue(result.startswith("https://project.supabase.co/storage/v1/object/public/claudia-editorial-library/law/"))
                self.assertNotIn("base64",result)
                self.assertEqual(result,select_library_image(lead,{"section":"news"},"https://project.supabase.co"))

    def test_embedded_data_uri_selection_is_deterministic(self):
        records = [
            {"category":"law","filename":name,"data":"data:image/jpeg;base64,QUJD"}
            for name in ["set_b_police_cruiser_response.jpg","set_b_handcuffs_law_enforcement_symbol.jpg"]
        ]
        with tempfile.TemporaryDirectory() as td:
            library=Path(td)/"library.html"
            library.write_text('<script id="claudia-image-data" type="application/json">'+json.dumps(records)+'</script>')
            with patch("scripts.claudia_image_library.LIBRARY_PATH", library):
                lead={"id":"lead-123","title":"Police report"}
                result=select_library_image(lead,{"section":"news"})
                self.assertTrue(result.startswith("data:image/jpeg;base64,"))
                self.assertEqual(result,select_library_image(lead,{"section":"news"}))
        self.assertIn("Illustrative image",image_caption("law"))

if __name__ == "__main__": unittest.main()
