import unittest
from scripts.claudia_public_story_smoke import verify_story_html

class PublicStorySmokeTests(unittest.TestCase):
    def test_verifies_server_rendered_title_source_and_owned_image_label(self):
        post = {
            "title": "Chattanooga Park Reopens",
            "body": "Story body.\n\n### Sources\n- [Publisher](https://publisher.example/story)",
            "image_url": "https://project.supabase.co/storage/v1/object/public/claudia-editorial-library/community/park.jpg",
        }
        page = (
            "<html><title>Chattanooga Park Reopens</title>"
            "<h1>Chattanooga Park Reopens</h1>"
            "<a href=\"https://publisher.example/story\">Publisher</a>"
            "<img class=\"story-image\" src=\"https://project.supabase.co/storage/v1/object/public/claudia-editorial-library/community/park.jpg\">"
            "<figcaption>Illustrative image</figcaption></html>"
        )
        self.assertEqual(verify_story_html(post, page)[0], True)

    def test_rejects_missing_source_link(self):
        post = {"title":"A Local Story","body":"### Sources\n- [Publisher](https://publisher.example/story)","image_url":None}
        page = "<html><h1>A Local Story</h1></html>"
        ok, reason = verify_story_html(post, page)
        self.assertFalse(ok)
        self.assertIn("source links", reason)

    def test_accepts_no_image_when_story_and_source_render(self):
        post = {"title":"A Local Story","body":"### Sources\n- [Publisher](https://publisher.example/story)","image_url":None}
        page = '<html><h1>A Local Story</h1><a href="https://publisher.example/story">Publisher</a></html>'
        self.assertTrue(verify_story_html(post, page)[0])

if __name__ == "__main__":
    unittest.main()
