import unittest
from unittest.mock import patch
from scripts import claudia_image_tools as tools

JPEG=b"\xff\xd8\xff\xe0"+b"0"*64

class ImageToolTests(unittest.TestCase):
    def test_sniff_type_uses_real_bytes(self):
        self.assertEqual(tools.sniff_type(JPEG),"image/jpeg")
        self.assertEqual(tools.sniff_type(b"\x89PNG\r\n\x1a\n"+b"0"*20),"image/png")
        self.assertIsNone(tools.sniff_type(b"<html>not an image</html>"))

    def test_download_refuses_private_targets(self):
        with self.assertRaises(ValueError):
            tools.download_image("https://127.0.0.1/a.jpg")
        with self.assertRaises(ValueError):
            tools.download_image("http://example.com/a.jpg")

    @patch("scripts.claudia_image_tools._storage_request",return_value=(200,"{}"))
    def test_rehost_returns_public_storage_url(self,mocked):
        url=tools.rehost_image("https://db.example","k","lead 1",JPEG,"image/jpeg")
        self.assertTrue(url.startswith("https://db.example/storage/v1/object/public/claudia-source-images/lead%201/"))
        self.assertTrue(url.endswith(".jpg"))

    @patch("scripts.claudia_image_tools.rehost_image",return_value="https://db.example/storage/v1/object/public/claudia-source-images/x.png")
    @patch("scripts.claudia_image_tools.capture_lead_image",return_value=(b"png","image/png"))
    @patch("scripts.claudia_image_tools.download_image",side_effect=ValueError("blocked"))
    def test_capture_is_used_when_download_fails(self,mock_dl,mock_cap,mock_up):
        result=tools.acquire_and_copy("https://db.example","k","1","https://pub.example/a.jpg","https://pub.example/story")
        self.assertEqual(result["method"],"captured")
        mock_cap.assert_called_once()

    @patch("scripts.claudia_image_tools.capture_lead_image",return_value=None)
    @patch("scripts.claudia_image_tools.download_image",side_effect=ValueError("blocked"))
    def test_returns_none_when_nothing_works(self,mock_dl,mock_cap):
        self.assertIsNone(tools.acquire_and_copy("https://db.example","k","1","https://pub.example/a.jpg","https://pub.example/story"))

if __name__=="__main__":unittest.main()
