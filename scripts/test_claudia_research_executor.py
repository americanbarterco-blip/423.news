import unittest
from unittest.mock import patch
from scripts.claudia_research_executor import tokens, similarity, safe_url, feed_items, PageParser, retry_patch, evidence_insert_path, google_news_candidates, url_domain, retryable_http_status, MAX_CANDIDATES, TIMEOUT, publisher_article_url
class ResearchExecutorTests(unittest.TestCase):
    def test_research_fetch_budget_is_bounded(self):
        self.assertEqual(MAX_CANDIDATES,2)
        self.assertEqual(TIMEOUT,6)

    def test_evidence_insert_targets_unique_constraint(self):
        self.assertEqual(evidence_insert_path(), "rest/v1/claudia_story_evidence?on_conflict=lead_id,evidence_type,url")

    def test_domain_uses_final_publisher_host(self):
        self.assertEqual(url_domain("https://www.news.example/article"),"news.example")
    def test_retryable_http_statuses(self):
        self.assertTrue(retryable_http_status(429))
        self.assertTrue(retryable_http_status(503))
        self.assertFalse(retryable_http_status(404))
        self.assertFalse(retryable_http_status(401))
    def test_overlap_scoring(self):
        self.assertGreater(similarity("Cleveland schools announce winter event","Cleveland schools winter event"),0.4)
    def test_unrelated_topic_low(self):
        self.assertLess(similarity("Cleveland school winter event","Miami beach tourism"),0.1)
    def test_local_urls_rejected(self):
        for url in ("http://localhost/a","http://127.0.0.1/","file:///etc/passwd","https://host.local/a"):
            with self.assertRaises(ValueError):safe_url(url)
    @patch("scripts.claudia_research_executor.socket.getaddrinfo",side_effect=__import__("socket").gaierror("DNS unavailable"))
    def test_dns_resolution_failure_fails_closed(self,_mock):
        with self.assertRaises(ValueError):safe_url("https://unresolvable.example/news")
    @patch("scripts.claudia_research_executor.socket.getaddrinfo",return_value=[(2,1,6,"",("93.184.216.34",0))])
    def test_public_https_accepted(self,_mock):
        self.assertEqual(safe_url("https://example.org/news"),"https://example.org/news")
    def test_feed_rss_and_atom_links(self):
        xml='<rss><channel><item><title>County announces park opening</title><link>https://county.gov/park</link><description>New public park</description></item></channel></rss>'
        rows=feed_items(xml,"https://county.gov/rss")
        self.assertEqual(rows[0]["url"],"https://county.gov/park")
        self.assertIn("park",rows[0]["title"])
    @patch("scripts.claudia_research_executor.safe_url",side_effect=lambda url:url)
    @patch("scripts.claudia_research_executor.fetch_raw")
    def test_google_news_finds_independent_publisher(self,mock_fetch,_mock_safe):
        xml='<rss><channel><item><title>Cleveland school board meeting update</title><link>https://news.google.com/rss/articles/ABCD?oc=5</link><description>Budget agenda at public meeting</description><source url="https://news.example">Example Local News</source></item></channel></rss>'
        mock_fetch.return_value=(xml,"application/rss+xml","https://news.google.com/rss/search")
        task={"title":"Cleveland school board meeting","result":{"summary":"budget meeting agenda","lead_url":"https://original.example/story"}}
        rows=google_news_candidates(task)
        self.assertEqual(rows[0]["source_name"],"Example Local News")
        self.assertEqual(rows[0]["url"],"https://news.google.com/rss/articles/ABCD?oc=5")
        self.assertEqual(rows[0]["source_url"],"https://news.example")
    def test_retry_backoff_and_exhaustion(self):
        patch,delay=retry_patch({"attempt_count":2,"max_attempts":4},RuntimeError("temporary"))
        self.assertEqual(patch["status"],"queued")
        self.assertEqual(delay,600)
        exhausted,delay2=retry_patch({"attempt_count":4,"max_attempts":4},ValueError("bad input"))
        self.assertEqual(exhausted["status"],"blocked")
        self.assertIsNone(delay2)
    def test_google_news_candidates_must_resolve_to_publisher_url(self):
        with patch('scripts.claudia_research_executor.resolve_google_news_url',return_value='https://publisher.example/story'):
            self.assertEqual(publisher_article_url('https://news.google.com/rss/articles/CBMiabc?oc=5'),'https://publisher.example/story')
        with patch('scripts.claudia_research_executor.resolve_google_news_url',return_value=None):
            self.assertEqual(publisher_article_url('https://news.google.com/rss/articles/CBMiabc?oc=5'),'')
        self.assertEqual(publisher_article_url('https://publisher.example/story'),'https://publisher.example/story')

    def test_page_parser_discards_site_header_and_keeps_article_header(self):
        html='<html><head><title>Publisher home</title></head><body><header>Skip to main content<nav>Home News Sports</nav></header><main><article><header><h1>County approves park project</h1></header><p>The county commission approved the next phase of a public park project at its December meeting.</p><p>Staff will prepare final cost estimates and a construction schedule for public review.</p></article></main><footer>Copyright publisher</footer></body></html>'
        parser=PageParser();parser.feed(html);excerpt=parser.result()['excerpt']
        self.assertIn('County approves park project',excerpt)
        self.assertIn('final cost estimates',excerpt)
        self.assertNotIn('Skip to main content',excerpt)
        self.assertNotIn('Home News Sports',excerpt)
        self.assertNotIn('Copyright publisher',excerpt)
    def test_html_title_and_text(self):
        parser=PageParser();parser.feed("<html><title>School Board Update</title><p>Meeting on Tuesday</p><script>noise</script></html>")
        data=parser.result()
        self.assertEqual(data["title"],"School Board Update")
        self.assertIn("Meeting on Tuesday",data["excerpt"])
        self.assertNotIn("noise",data["excerpt"])
    def test_short_list_lines_and_boilerplate(self):
        parser=PageParser();parser.feed("<nav>Home News Sports</nav><article><p>Police arrested seven men.</p><ul><li>John Doe, 34</li><li>Rick Roe, 41</li></ul></article><footer>Copyright</footer>")
        ex=parser.result()["excerpt"]
        self.assertIn("John Doe, 34",ex);self.assertIn("Rick Roe, 41",ex)
        self.assertNotIn("Home News",ex);self.assertNotIn("Copyright",ex)
        self.assertEqual(ex.count("\n"),2)
if __name__=="__main__":unittest.main()
