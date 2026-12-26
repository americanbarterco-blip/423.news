import unittest
from unittest.mock import patch
from scripts.claudia_discovery import parse_feed, parse_html, parse_feature_image, parse_feature_image_details, fingerprint, table_for_edition, discover_source, normalize_lead_record, INGEST_COLUMNS

class DiscoveryTests(unittest.TestCase):

    @patch("scripts.claudia_discovery.fetch",return_value=('<rss><channel><item><title>County park opens</title><link>https://example.org/park</link></item></channel></rss>',"application/rss+xml"))
    def test_discover_source_returns_feed_type_and_edition(self,mock_fetch):
        rows,source_type=discover_source({"name":"Example","url":"https://example.org/feed","type":"feed","edition":"423"})
        self.assertEqual(source_type,"feed")
        self.assertEqual(rows[0]["edition"],"423")
        self.assertEqual(rows[0]["source_type"],"feed")

    def test_feed_rss_item(self):
        xml='<rss><channel><item><title>County opens new public park</title><link>https://example.org/park</link><description>Park information</description><pubDate>Sat, 21 Nov 2026 12:00:00 GMT</pubDate></item></channel></rss>'
        source={"name":"Example","url":"https://example.org/feed","type":"feed"}
        rows=parse_feed(xml,source)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["title"],"County opens new public park")
        self.assertEqual(rows[0]["url"],"https://example.org/park")
    def test_rss_media_content_image(self):
        xml='<rss xmlns:media="http://search.yahoo.com/mrss/"><channel><item><title>Fire department update</title><link>https://example.org/story</link><media:content url="/images/fire.jpg" medium="image" type="image/jpeg"/></item></channel></rss>'
        rows=parse_feed(xml,{"name":"Example","url":"https://example.org/feed","type":"feed"})
        self.assertTrue(rows[0]["notes"].startswith("CLAUDIA_SOURCE_IMAGE_URL:https://example.org/images/fire.jpg"))

    def test_publisher_feature_image_metadata(self):
        html='<html><head><meta property="og:image" content="/images/feature.jpg"></head></html>'
        self.assertEqual(parse_feature_image(html,"https://publisher.example/news/story"),"https://publisher.example/images/feature.jpg")

    def test_feature_image_prefers_open_graph_and_ignores_non_http(self):
        html='<meta name="twitter:image" content="data:image/png;base64,abc"><meta property="og:image" content="https://cdn.example/photo.jpg">'
        self.assertEqual(parse_feature_image(html,"https://publisher.example/story"),"https://cdn.example/photo.jpg")

    def test_feature_image_finds_high_resolution_srcset_candidate(self):
        html='<article><img src="/thumb.jpg" srcset="/small.jpg 400w, /original.jpg 1600w"></article>'
        self.assertEqual(parse_feature_image(html,"https://publisher.example/story"),"https://publisher.example/original.jpg")

    def test_feature_image_finds_lazy_loaded_original(self):
        html='<article><img data-src="https://cdn.publisher.example/photos/full-size.jpg"></article>'
        self.assertEqual(parse_feature_image(html,"https://publisher.example/story"),"https://cdn.publisher.example/photos/full-size.jpg")

    def test_feature_image_finds_jsonld_original(self):
        html='<script type="application/ld+json">{"@type":"NewsArticle","image":["https://cdn.publisher.example/photos/original.jpg"]}</script>'
        self.assertEqual(parse_feature_image(html,"https://publisher.example/story"),"https://cdn.publisher.example/photos/original.jpg")

    def test_feature_image_details_retain_image_license_credit_and_alt_text(self):
        html='<script type="application/ld+json">{"@type":"NewsArticle","image":{"@type":"ImageObject","url":"https://cdn.publisher.example/photos/original.jpg","license":"https://creativecommons.org/licenses/by/4.0/","creator":{"@type":"Person","name":"A. Photographer"},"caption":"A bridge after the storm"}}</script>'
        details=parse_feature_image_details(html,"https://publisher.example/story")
        self.assertEqual(details["image_url"],"https://cdn.publisher.example/photos/original.jpg")
        self.assertEqual(details["license"],"https://creativecommons.org/licenses/by/4.0/")
        self.assertEqual(details["credit"],"A. Photographer")
        self.assertEqual(details["alt_text"],"A bridge after the storm")

    def test_article_image_without_image_specific_license_is_not_assumed_reusable(self):
        html='<script type="application/ld+json">{"@type":"NewsArticle","image":["https://cdn.publisher.example/photos/original.jpg"]}</script>'
        details=parse_feature_image_details(html,"https://publisher.example/story")
        self.assertEqual(details["image_url"],"https://cdn.publisher.example/photos/original.jpg")
        self.assertNotIn("license",details)

    def test_memphis_edition_routes_to_separate_table(self):
        self.assertEqual(table_for_edition("memphis"),"claudia_memphis_story_leads")
        self.assertEqual(table_for_edition("knoxville"),"claudia_knoxville_story_leads")
        self.assertEqual(table_for_edition("nashville"),"claudia_nashville_story_leads")
        self.assertEqual(table_for_edition("423"),"claudia_story_leads")
        self.assertEqual(table_for_edition(None),"claudia_story_leads")

    def test_bulk_ingest_normalizes_optional_fields(self):
        first=normalize_lead_record({"title":"Park opens","url":"https://county.example/park","source_name":"County","source_url":"https://county.example","source_type":"web","notes":"image note","edition":"423"})
        second=normalize_lead_record({"title":"Road closes","url":"https://news.example/road","source_name":"News"})
        self.assertEqual(tuple(first.keys()),INGEST_COLUMNS)
        self.assertEqual(tuple(second.keys()),INGEST_COLUMNS)
        self.assertEqual(first["source_type"],"web")
        self.assertEqual(second["source_url"],"https://news.example/road")
        self.assertEqual(second["summary"],"")
        self.assertEqual(second["notes"],"")
        self.assertIsNone(second["published"])
        self.assertEqual(second["status"],"new")
    def test_atom_link(self):
        xml='<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>School announces winter concert</title><link href="https://example.org/event"/><updated>2026-11-20</updated></entry></feed>'
        rows=parse_feed(xml,{"name":"Atom","url":"https://example.org","type":"feed"})
        self.assertEqual(rows[0]["url"],"https://example.org/event")
    def test_html_links_filter_and_resolve(self):
        html='<a href="/news/local-community-event-announcement">Local community event announcement has long title</a><a href="javascript:bad">ignore this link</a><a href="/x">tiny</a>'
        rows=parse_html(html,{"name":"Web","url":"https://example.org/news","type":"web"})
        self.assertEqual(rows[0]["url"],"https://example.org/news/local-community-event-announcement")
        self.assertEqual(len(rows),1)
    def test_url_fingerprint_stable(self):
        self.assertEqual(fingerprint("https://example.org/a"),fingerprint("https://example.org/a"))
        self.assertNotEqual(fingerprint("https://example.org/a"),fingerprint("https://example.org/b"))
if __name__=="__main__": unittest.main()
