import unittest
from pathlib import Path

class StoryWorkerImageAllowlistTests(unittest.TestCase):
    def test_server_rendered_stories_allow_claudia_source_images(self):
        worker = (Path(__file__).resolve().parents[1] / "_worker.js").read_text(encoding="utf-8")
        source_bucket = '"/storage/v1/object/public/claudia-source-images/"'
        self.assertIn(source_bucket, worker)
        self.assertIn("image.indexOf(sourceBase) === 0", worker)

    def test_server_rendered_story_labels_editorial_library_images_as_illustrations(self):
        worker = (Path(__file__).resolve().parents[1] / "_worker.js").read_text(encoding="utf-8")
        self.assertIn('image.indexOf(SUPABASE_URL + "/storage/v1/object/public/claudia-editorial-library/") === 0', worker)

    def test_client_story_reader_and_worker_allow_same_source_bucket(self):
        root = Path(__file__).resolve().parents[1]
        worker = (root / "_worker.js").read_text(encoding="utf-8")
        reader = (root / "story-page.js").read_text(encoding="utf-8")
        self.assertIn("claudia-source-images/", worker)
        self.assertIn("claudia-source-images/", reader)

if __name__ == "__main__":
    unittest.main()
