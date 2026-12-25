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

    def test_generic_community_story_gets_no_unmatched_library_image(self):
        records = [
            {"category":"community","filename":name,"data":"data:image/jpeg;base64,QUJD"}
            for name in ["set_b_chattanooga_skyline_sunset.jpg","set_b_downtown_main_street.jpg"]
        ]
        with tempfile.TemporaryDirectory() as td:
            library=Path(td)/"library.html"
            library.write_text('<script id="claudia-image-data" type="application/json">'+json.dumps(records)+'</script>')
            with patch("scripts.claudia_image_library.LIBRARY_PATH", library):
                result=select_library_image(
                    {"id":"community-1","title":"Community volunteers open new center"},
                    {"section":"news","topic":"community"},
                    "https://project.supabase.co")
                self.assertIsNone(result)

    def test_generic_civic_and_geographic_words_do_not_select_a_flag_or_skyline(self):
        from scripts.claudia_image_library import _best_file
        self.assertIsNone(_best_file("government",{"title":"City council reopens a neighborhood skatepark","summary":"State officials attended"},"","seed"))
        self.assertIsNone(_best_file("government",{"title":"Chattown Skatepark Reopens After Major Redevelopment","summary":"City of Chattanooga opens a new recreation park"},"> **Editorial status:** checked.\n> **Sensitivity flag: none triggered by the current text scan.**","seed",{"set_b_tennessee_state_flag.jpg"}))
        self.assertIsNone(_best_file("community",{"title":"Missing mother found in Meigs County","summary":"Family from Chattanooga"},"","seed",{"set_b_chattanooga_skyline_sunset.jpg"}))

    def test_file_inside_category_follows_the_story(self):
        from scripts.claudia_image_library import _best_file
        self.assertIn("handcuffs",_best_file("law",{"title":"Seven arrested","summary":""},"suspects charged","x"))
        self.assertIn("gavel",_best_file("law",{"title":"Judge sentences man","summary":""},"","x"))
        self.assertIn("tornado",_best_file("weather",{"title":"Tornado warning issued","summary":""},"","x"))

    def test_skatepark_is_not_misclassified_as_camping_or_generic_outdoors(self):
        from scripts.claudia_image_library import _matched_category, _best_file
        lead={"title":"Chattown Skatepark Reopens After Major Redevelopment","summary":"The city reopened the skate park after renovations."}
        self.assertIsNone(_matched_category(lead,{"section":"news","topic":"general"}))
        self.assertIsNone(_best_file("outdoors",lead,"","seed"))

    def test_roadwork_can_use_excavator_but_crash_cannot(self):
        from scripts.claudia_image_library import _best_file
        self.assertIn("excavator",_best_file("transportation",{"title":"Road construction begins on Highway 11","summary":""},"","seed") or "")

    def test_crash_story_never_gets_the_excavator(self):
        from scripts.claudia_image_library import _best_file, match_library_image
        lead={"id":"c1","title":"Fatal multi-vehicle crash on I-75","summary":""}
        for seed in ("1","2","3","4","5","6","7","8"):
            self.assertNotIn("excavator",_best_file("transportation",lead,"",seed) or "")
        self.assertIsNone(_best_file("transportation",{"title":"Fatal crash","summary":""},"","x"))
        self.assertIsNone(match_library_image({"title":"Fatal crash","summary":""},{"section":"news","topic":"traffic"}))

if __name__ == "__main__": unittest.main()