import base64
import json
import os
import unittest
from unittest.mock import patch
from scripts import claudia_ai_image_generation as generation
from scripts.claudia_draft_writer import ai_image_retry_count

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 128


class ClaudiaAIImageGenerationTests(unittest.TestCase):
    def test_ai_retry_counter_is_independent_of_legacy_image_retries(self):
        self.assertEqual(ai_image_retry_count("CLAUDIA_IMAGE_RETRY_COUNT:2"), 0)
        self.assertEqual(ai_image_retry_count("CLAUDIA_IMAGE_RETRY_COUNT:2\\nCLAUDIA_AI_IMAGE_RETRY_COUNT:1"), 1)

    def test_prompt_names_only_the_story_subject(self):
        prompt = generation.build_image_prompt(
            {"title": "Curriculum expands at local schools", "summary": "Teachers add new lessons."}, {"section": "news"})
        self.assertIn("Curriculum expands", prompt)
        for word in ("tent", "backhoe", "construction", "collision", "gore", "injur", "vehicle"):
            self.assertNotIn(word, prompt.lower())

    @patch.dict(os.environ, {"CLOUDFLARE_ACCOUNT_ID": "a", "CLOUDFLARE_API_TOKEN": "t"})
    @patch("scripts.claudia_ai_image_generation.urllib.request.urlopen")
    def test_sensitive_stories_are_never_generated(self, mocked_open):
        for title in ("Human remains discovered near I-75", "Two injured in crash", "Man charged after pursuit"):
            self.assertIsNone(generation.generate_editorial_image("https://db.example", "k", "l", {"title": title}, {}, ""))
        mocked_open.assert_not_called()

    @patch.dict(os.environ, {"CLOUDFLARE_ACCOUNT_ID": "account-1", "CLOUDFLARE_API_TOKEN": "token-1"})
    @patch("scripts.claudia_ai_image_generation.rehost_image", return_value="https://db.example/storage/v1/object/public/claudia-source-images/lead-ai/generated.jpg")
    @patch("scripts.claudia_ai_image_generation.image_size", return_value=(1024, 1024))
    @patch("scripts.claudia_ai_image_generation.urllib.request.urlopen")
    def test_generates_validates_and_rehosts_image(self, mocked_open, mocked_size, mocked_rehost):
        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self):
                return json.dumps({"success": True, "result": {"image": base64.b64encode(JPEG).decode()}}).encode()
        mocked_open.return_value = Response()
        result = generation.generate_editorial_image(
            "https://db.example", "service-key", "lead-1",
            {"title": "Library adds evening hours", "summary": "New schedule"},
            {"section": "news", "topic": "traffic"},
            "Several vehicles were involved in a collision on the interstate."
        )
        self.assertTrue(result["url"].startswith("https://db.example/"))
        self.assertIn("AI-generated illustrative image", result["alt"])
        request = mocked_open.call_args.args[0]
        self.assertIn("/ai/run/@cf/black-forest-labs/flux-1-schnell", request.full_url)
        self.assertEqual(json.loads(request.data)["steps"], 4)
        mocked_rehost.assert_called_once()

    @patch.dict(os.environ, {}, clear=True)
    def test_skips_cleanly_when_cloudflare_credentials_are_missing(self):
        self.assertIsNone(generation.generate_editorial_image(
            "https://db.example", "service-key", "lead-1", {"title": "Story"}, {}, "Full story"
        ))


if __name__ == "__main__":
    unittest.main()
