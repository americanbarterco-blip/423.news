from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]


class NewsroomIntegrationTests(unittest.TestCase):
    def read(self, path):
        return (ROOT / path).read_text(encoding="utf-8")

    def test_homepage_community_and_news_scripts_have_valid_https_regexes(self):
        citizens = self.read("home-citizens.js")
        news = self.read("news.html")
        self.assertNotIn("/^https:///i", citizens)
        self.assertNotIn("/^https:///i", news)
        self.assertIn(r"/^https:\/\//i", citizens)
        self.assertIn(r"/^https:\/\//i", news)
        self.assertIn(r".replace(/\s+/g, ' ')", citizens)

    def test_report_detail_uses_the_archived_story_photo(self):
        report = self.read("report.html")
        self.assertIn("select=slug,title,body,image_url", report)
        self.assertIn("if (!r.image_url && full.image_url) r.image_url = full.image_url", report)
        self.assertIn("Original image source", report)

    def test_homepage_and_news_section_request_report_image_fields(self):
        app = self.read("app.js")
        self.assertIn("headline,ts,image_url", app)
        self.assertIn("summary,ts,image_url", app)
        self.assertIn("var image = safeImg(report.image_url)", app)
        self.assertIn("photos?($|[^a-z0-9])", app)

    def test_admin_publishing_syncs_approved_image_to_live_wire(self):
        admin = self.read("supabase/functions/admin/index.ts")
        self.assertIn("const syncClaudiaReportImage", admin)
        self.assertIn("imageByReport.set(String(report.id)", admin)
        self.assertIn("claudia_report_image_sync", admin)
        self.assertIn("story_report_image_sync", admin)

    def test_live_wire_uses_approved_library_and_never_guesses_missing_asset_paths(self):
        wire = self.read("live-wire.html")
        visuals = self.read("claudia-editorial-visuals.js")
        self.assertIn("if (!original) return '';", wire)
        self.assertNotIn("assets/live-wire/423-live-wire-", wire)
        self.assertIn("var WIRE_LIBRARY_IMAGES = true;", visuals)
        self.assertIn("type === 'wire' && WIRE_LIBRARY_IMAGES", visuals)
        self.assertIn("Illustrative image — representative artwork", visuals)

    def test_live_wire_image_columns_are_declared_in_a_migration(self):
        migration = self.read("supabase/migrations/202612230001_news_reports_image_metadata.sql")
        for column in ("image_url", "image_source", "image_credit", "image_alt"):
            self.assertIn("add column if not exists " + column, migration)


if __name__ == "__main__":
    unittest.main()
