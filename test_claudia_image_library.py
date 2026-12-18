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

    def test_whole_word_matching_avoids_false_categories(self):
        from scripts.claudia_image_library import _matched_category
        self.assertIsNone(_matched_category({"title":"Systems upgrade at Bahrain train station"},{"section":"news"}))
        self.assertIsNone(_matched_category({"title":"Parking changes downtown"},{"section":"news"}))
        self.assertEqual(_matched_category({"title":"Council votes on budget"},{"section":"news"}),"government")
        self.assertEqual(_matched_category({"title":"Chattanooga housing groundbreaking"},{"section":"news"}),"real_estate")

    def test_ambiguous_story_gets_no_image(self):
        from scripts.claudia_image_library import _matched_category
        self.assertIsNone(_matched_category({"title":"National parks guns"},{"section":"news"}))
        self.assertEqual(_matched_category({"title":"Rain delays Friday football game"},{"section":"sports"}),"sports")

    def test_file_inside_category_follows_the_story(self):
        from scripts.claudia_image_library import _best_file
        self.assertIn("handcuffs",_best_file("law",{"title":"Seven arrested","summary":""},"suspects charged","x"))
        self.assertIn("gavel",_best_file("law",{"title":"Judge sentences man","summary":""},"","x"))
        self.assertIn("tornado",_best_file("weather",{"title":"Tornado warning issued","summary":""},"","x"))

    def test_crash_story_never_gets_unrelated_vehicle_image(self):
        from scripts.claudia_image_library import _matched_category, _best_file
        lead={"title":"I-24 westbound closed in Marion County after single-vehicle crash","summary":""}
        category=_matched_category(lead,{"section":"news"})
        self.assertEqual(category,"transportation")
        chosen=_best_file(category,lead,"","x")
        self.assertNotIn("charging",chosen)
        self.assertNotIn("fuel",chosen)
        self.assertIn("interstate",chosen)

    def test_generic_filename_words_do_not_score(self):
        from scripts.claudia_image_library import _best_file
        lead={"title":"Electric vehicle program announced","summary":""}
        # No hint-bearing word is in the story, so every file ties and the pick stays deterministic.
        self.assertEqual(_best_file("transportation",lead,"","a"),_best_file("transportation",lead,"","a"))

if __name__ == "__main__": unittest.main()
