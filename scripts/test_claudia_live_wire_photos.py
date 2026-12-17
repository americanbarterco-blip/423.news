from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent.parent


class ClaudiaLiveWirePhotoTests(unittest.TestCase):
    def test_report_page_loads_the_archived_original_image(self):
        report = (ROOT / "report.html").read_text(encoding="utf-8")
        self.assertIn("function fetchArchivedStoryPhoto(report)", report)
        self.assertIn("select=image_url,body&slug=eq.", report)
        self.assertIn("class=\"report-photo\"", report)
        self.assertIn("Original image source", report)
        self.assertIn("Photo report awaiting review", report)

    def test_photo_headlines_are_hidden_from_public_report_lists_until_image_exists(self):
        live_wire = (ROOT / "live-wire.html").read_text(encoding="utf-8")
        news = (ROOT / "news.html").read_text(encoding="utf-8")
        self.assertIn("const photoHeadline", live_wire)
        self.assertIn("!photoHeadline(row.headline || row.title) || hasPhoto(row)", live_wire)
        self.assertIn("function visibleReports(rows)", news)
        self.assertIn("!photoRequired(r)||/^https:", news)
        homepage = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("summary,ts,image_url", homepage)
        self.assertIn("report.image_url || ''", homepage)

    def test_report_page_inline_javascript_parses(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("Node.js is not installed in this test environment")
        report = (ROOT / "report.html").read_text(encoding="utf-8")
        scripts = re.findall(r"<script(?![^>]*src=)[^>]*>(.*?)</script>", report, flags=re.IGNORECASE | re.DOTALL)
        self.assertTrue(scripts, "report.html must contain its report renderer script")
        with tempfile.TemporaryDirectory() as directory:
            for index, script in enumerate(scripts):
                path = Path(directory) / ("report-inline-" + str(index) + ".js")
                path.write_text(script, encoding="utf-8")
                result = subprocess.run([node, "--check", str(path)], capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)

    def test_archiver_syncs_the_approved_photo_to_the_live_wire_record(self):
        admin = (ROOT / "supabase/functions/admin/index.ts").read_text(encoding="utf-8")
        self.assertIn("const imageByReport = new Map<string, string>()", admin)
        self.assertIn("imageByReport.set(String(report.id), art.url)", admin)
        self.assertIn("news_reports?id=eq.' + encodeURIComponent(String(report.id))", admin)
        self.assertIn("JSON.stringify({ image_url: imageUrl })", admin)
        self.assertIn("JSON.stringify({ image_url: image.url })", admin)


if __name__ == "__main__":
    unittest.main()
