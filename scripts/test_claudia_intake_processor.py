import unittest
from unittest.mock import patch
import socket, zipfile
from io import BytesIO
from scripts.claudia_intake_processor import extract_bytes, resolve_public, guard_archive, youtube_url

class ClaudiaIntakeProcessorTests(unittest.TestCase):
    def test_extracts_plain_text(self):
        title, summary, text, image_url = extract_bytes(b"Council approved the road project on Tuesday.", "text/plain", "meeting.txt")
        self.assertEqual(title, "meeting")
        self.assertIn("road project", text)
        self.assertTrue(summary)
        self.assertEqual(image_url, "")

    def test_extracts_html_title_and_visible_text(self):
        html = b"<html><head><title>County road update</title><meta name='description' content='Bridge work begins'><meta property='og:image' content='/media/bridge.jpg'></head><body><p>Crews begin work Monday.</p><script>ignore this</script></body></html>"
        title, summary, text, image_url = extract_bytes(html, "text/html", "page.html")
        self.assertEqual(title, "County road update")
        self.assertEqual(summary, "Bridge work begins")
        self.assertIn("Crews begin work Monday", text)
        self.assertNotIn("ignore this", text)
        self.assertEqual(image_url, "/media/bridge.jpg")

    @patch("scripts.claudia_intake_processor.socket.getaddrinfo",
           return_value=[(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.0.0.8", 443))])
    def test_rejects_private_dns_destination(self, _mock):
        with self.assertRaises(ValueError):
            resolve_public("internal.example", 443)

    @patch("scripts.claudia_intake_processor.socket.getaddrinfo",
           side_effect=socket.gaierror("DNS failure"))
    def test_dns_failure_fails_closed(self, _mock):
        with self.assertRaises(socket.gaierror):
            resolve_public("missing.example", 443)

    @patch("scripts.claudia_intake_processor.socket.getaddrinfo",
           return_value=[(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 443))])
    def test_accepts_public_dns_destination(self, _mock):
        self.assertEqual(resolve_public("example.org", 443), "93.184.216.34")


    def test_rejects_unsafe_office_archive_paths(self):
        archive=BytesIO()
        with zipfile.ZipFile(archive,"w") as z:
            z.writestr("../escape.txt","not safe")
        with self.assertRaises(ValueError):
            guard_archive(archive.getvalue())


    def test_youtube_allowlist_is_exact(self):
        self.assertTrue(youtube_url("https://youtu.be/abc123"))
        self.assertTrue(youtube_url("https://www.youtube.com/watch?v=abc123"))
        self.assertFalse(youtube_url("https://youtube.com.evil.example/watch?v=abc123"))

if __name__ == "__main__":
    unittest.main()
