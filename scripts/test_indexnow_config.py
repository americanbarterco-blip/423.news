import re
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KEY_FILE = ROOT / "ef61166f0435493c9aae43c3d90a25cf.txt"
DEPLOY_WORKFLOW = ROOT / ".github/workflows/deploy-423-news-cloudflare.yml"
SITEMAP = ROOT / "sitemap.xml"
ROBOTS = ROOT / "robots.txt"
PAGES_WORKFLOW = ROOT / ".github/workflows/refresh-story-sitemap.yml"

class IndexNowDeploymentTests(unittest.TestCase):
    def test_verification_key_matches_filename(self):
        key = KEY_FILE.read_text(encoding="utf-8").strip()
        self.assertEqual(KEY_FILE.stem, key)
        self.assertRegex(key, r"^[a-f0-9]{32}$")

    def test_cloudflare_deploy_triggers_on_every_main_push(self):
        workflow = DEPLOY_WORKFLOW.read_text(encoding="utf-8")
        push_match = re.search(
            r"(?m)^  push:\s*\n((?:^ {4,}.*\n)*)",
            workflow,
        )
        self.assertIsNotNone(push_match, "Cloudflare workflow must define a push trigger")
        push_config = push_match.group(1)
        self.assertRegex(
            push_config,
            r"(?m)^    branches:\s*\[main\]\s*$",
            "Cloudflare deployment must run for pushes to main",
        )
        self.assertNotRegex(
            push_config,
            r"(?m)^    paths(?:-ignore)?:",
            "Cloudflare deployment must not filter out text-asset changes",
        )

    def test_sitemap_lists_unique_clean_canonical_urls(self):
        ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
        root = ET.parse(SITEMAP).getroot()
        locs = [node.text.strip() for node in root.findall(f".//{ns}loc") if node.text]
        self.assertTrue(locs)
        self.assertEqual(len(locs), len(set(locs)), "Sitemap locations should be unique")
        self.assertFalse(any(url.endswith(".html") for url in locs), "Sitemap should use clean canonical routes")
        self.assertFalse(any(url.startswith("http://423.news/") for url in locs), "Sitemap should use HTTPS")

    def test_pages_deploy_triggers_for_indexnow_key_and_workflow(self):
        workflow = PAGES_WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("  push:", workflow)
        self.assertIn('      - "ef61166f0435493c9aae43c3d90a25cf.txt"', workflow)
        self.assertIn('      - ".github/workflows/refresh-story-sitemap.yml"', workflow)

    def test_indexnow_submission_includes_root_homepage(self):
        workflow = (ROOT / ".github/workflows/indexnow-submit.yml").read_text(encoding="utf-8")
        self.assertIn(r"[^<]*", workflow)
        self.assertIn("https://api.indexnow.org/indexnow", workflow)

    def test_new_feature_pages_are_in_clean_sitemap(self):
        ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
        root = ET.parse(SITEMAP).getroot()
        locs = {node.text.strip() for node in root.findall(f".//{ns}loc") if node.text}
        expected = {
            "https://423.news/outdoors",
            "https://423.news/es/outdoors",
            "https://423.news/tennessee-lottery",
            "https://423.news/es/loteria-tennessee",
            "https://423.news/arcade/",
            "https://423.news/arcade/games/chess",
            "https://423.news/arcade/games/chess-masterclass",
        }
        self.assertTrue(expected.issubset(locs), "New feature landing pages must be discoverable in the sitemap")

    def test_worker_resolves_new_clean_feature_routes(self):
        worker = (ROOT / "_worker.js").read_text(encoding="utf-8")
        for route in (
            '"/outdoors": "/outdoors.html"',
            '"/es/outdoors": "/es/outdoors.html"',
            '"/tennessee-lottery": "/tennessee-lottery.html"',
            '"/es/loteria-tennessee": "/es/loteria-tennessee.html"',
            '"/arcade/games/chess": "/arcade/games/chess.html"',
            '"/arcade/games/chess-masterclass": "/arcade/games/chess-masterclass.html"',
        ):
            self.assertIn(route, worker)


    def test_story_sources_renderer_receives_locale(self):
        worker = (ROOT / "_worker.js").read_text(encoding="utf-8")
        self.assertIn("function storyBodyHtml(body, isSpanish)", worker)
        self.assertIn("storyBodyHtml(body, isSpanish)", worker)
        self.assertIn('storyBodyHtml(displayBody, isSpanish) + "</div>" + actions', worker)

    def test_dynamic_story_sitemap_only_lists_renderable_unique_articles(self):
        worker = (ROOT / "_worker.js").read_text(encoding="utf-8")
        self.assertIn('select: "id,slug,section,title,body,created_at,updated_at"', worker)
        self.assertIn('!String(post.title || "").trim()', worker)
        self.assertIn('!String(post.body || "").trim()', worker)
        self.assertIn("const seenEnglish = new Set()", worker)
        self.assertIn('X-Sitemap-Source', worker)
        self.assertIn('X-Sitemap-Story-Count', worker)
        self.assertIn("return { xml: staticXml.replace", worker)
        self.assertIn("const sitemap = await buildSitemap(staticXml, env)", worker)
        self.assertIn('"X-Sitemap-Story-Count": String(sitemap.storyCount)', worker)
        self.assertNotIn('"X-Sitemap-Story-Count": String(entries.length)', worker)
        self.assertIn('status: "eq.approved"', worker)
        self.assertIn('status: "503"', worker)
        self.assertIn('"Retry-After": "300"', worker)
        self.assertIn('status: "eq.approved"', (ROOT / "scripts/generate-story-sitemap.mjs").read_text(encoding="utf-8"))
        self.assertNotIn('status: "in.(approved,auto_published)"', worker)

    def test_sitemap_excludes_thin_auto_digests_without_unpublishing_them(self):
        worker = (ROOT / "_worker.js").read_text(encoding="utf-8")
        self.assertIn("function sitemapTextWordCount(value)", worker)
        self.assertIn("function isIndexableSitemapStory(post)", worker)
        self.assertIn("sitemapTextWordCount(body) < 121", worker)
        self.assertIn("CLAUDIA_AUTO_PUBLISHED", worker)
        self.assertIn("const seenAutoTitles = new Set()", worker)
        self.assertIn("const isAutoImport = /^claudia-auto-/i.test(post.slug)", worker)
        self.assertIn("Keep them published and accessible", worker)

    def test_story_routes_redirect_to_server_rendered_canonical_templates(self):
        worker = (ROOT / "_worker.js").read_text(encoding="utf-8")
        self.assertIn('if (url.pathname === "/story" || url.pathname === "/es/historia")', worker)
        self.assertIn('url.pathname += ".html"', worker)
        self.assertIn('renderStoryRequest(request, env, url', worker)
        self.assertIn('X-Robots-Tag", "index, follow"', worker)

    def test_robots_points_to_canonical_sitemap(self):
        robots = ROBOTS.read_text(encoding="utf-8")
        self.assertIn("Sitemap: https://423.news/sitemap.xml", robots)

if __name__ == "__main__":
    unittest.main()
