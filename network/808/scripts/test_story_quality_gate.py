import unittest
from story_quality_gate import count_story_body_words, validate_story_body

class StoryQualityGateTests(unittest.TestCase):
    def test_rejects_short_body(self):
        self.assertFalse(validate_story_body("One two three")["valid"])

    def test_accepts_121_words(self):
        body = " ".join(["reporting"] * 121)
        self.assertEqual(count_story_body_words(body), 121)
        self.assertTrue(validate_story_body(body)["valid"])

    def test_sources_do_not_count(self):
        body = " ".join(["reporting"] * 120) + "\n\n### Sources\n" + " ".join(["source"] * 50)
        self.assertFalse(validate_story_body(body)["valid"])

    def test_links_count_as_link_text_not_url_tokens(self):
        body = " ".join(["reporting"] * 120) + " [official notice](https://example.com/very/long/url)"
        self.assertTrue(validate_story_body(body)["valid"])

if __name__ == "__main__":
    unittest.main()
