import unittest
from scripts.claudia_image_reconcile import clean_image_metadata, image_reconciliation_action

class ClaudiaImageReconcileTests(unittest.TestCase):
    def test_keep_only_exact_matching_library_artwork(self):
        self.assertEqual(image_reconciliation_action("same", {"url":"same"}), "keep")
        self.assertEqual(image_reconciliation_action("old", {"url":"new"}), "replace")
        self.assertEqual(image_reconciliation_action("old", None), "remove")

    def test_clean_metadata_preserves_article_source_link(self):
        body = (
            "Article body.\n\n"
            "*Original image source: [Publisher](https://publisher.example/story.jpg)*\n\n"
            "*Image/source attribution: Google News feed*\n\n"
            "*Image license / rights basis: rights remain with publisher*\n\n"
            "<!-- CLAUDIA_IMAGE_ALT: old unrelated artwork -->"
        )
        cleaned = clean_image_metadata(body)
        self.assertIn("Article body.", cleaned)
        self.assertIn("Original image source:", cleaned)
        self.assertNotIn("Google News feed", cleaned)
        self.assertNotIn("rights remain with publisher", cleaned)
        self.assertNotIn("old unrelated artwork", cleaned)

if __name__ == "__main__":
    unittest.main()
