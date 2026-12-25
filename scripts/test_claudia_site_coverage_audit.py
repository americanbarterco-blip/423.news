import tempfile, unittest
from pathlib import Path
from scripts.claudia_site_coverage_audit import audit, classify_link, resolve_target, read_internal_rewrites, extract_html_links

class CoverageAuditTests(unittest.TestCase):
 def test_link_parser_ignores_javascript_template_strings(self):
  source='<a href="/news">News</a><script>const link = `<a href="${esc(s.url)}">`;</script>'
  self.assertEqual(extract_html_links(source),["/news"])

 def test_hash_routes_and_external_links_ignored(self):
  self.assertIsNone(classify_link('#/news'))
  self.assertIsNone(classify_link('https://example.org'))
  self.assertEqual(classify_link('/about.html'),'/about.html')

 def test_clean_url_rewrite_resolves_to_existing_file(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);(root/'index.html').write_text('<title>Home</title><meta name="description" content="desc"><link rel="canonical" href="https://example.test/"><a href="/news">news</a>')
   (root/'news.html').write_text('<title>News</title>')
   (root/'_redirects').write_text('/news /news.html 200\n')
   report=audit(root)
   self.assertEqual(report['missing_local_links'],[])
   self.assertEqual(report['checked_local_links'],1)
   self.assertEqual(report['status'],'pass')

 def test_detects_broken_links_and_metadata(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);(root/'index.html').write_text('<title>Home</title><meta name="description" content="desc"><link rel="canonical" href="https://example.test/"><a href="/ok.html">ok</a><a href="/missing.html">broken</a>')
   (root/'ok.html').write_text('<title>OK</title>')
   report=audit(root)
   self.assertEqual(len(report['missing_local_links']),1)
   self.assertEqual(report['missing_local_links'][0]['href'],'/missing.html')
   self.assertEqual(report['status'],'needs_attention')

 def test_redirect_chain_and_missing_rewrite_target(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);(root/'index.html').write_text('<title>Home</title><meta name="description" content="desc"><link rel="canonical" href="https://example.test/"><a href="/old">old</a><a href="/perks">perks</a>')
   (root/'areas.html').write_text('<title>Areas</title>')
   (root/'_redirects').write_text('/old /areas 301\n/areas /areas.html 200\n')
   report=audit(root)
   self.assertEqual(report['missing_local_links'],[{'source':'index.html','href':'/perks','target':'perks'}])
   self.assertEqual(report['checked_local_links'],1)

 def test_audits_links_across_nested_pages_with_relative_paths(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);(root/'index.html').write_text('<title>Home</title><meta name="description" content="desc"><link rel="canonical" href="https://example.test/"><a href="/news">news</a>')
   (root/'news.html').write_text('<title>News</title>')
   (root/'es').mkdir()
   (root/'es'/'index.html').write_text('<title>Spanish</title><a href="../news.html">news</a><a href="missing.html">missing</a>')
   (root/'_redirects').write_text('/news /news.html 200\n')
   report=audit(root)
   self.assertEqual(report['pages_scanned'],3)
   self.assertEqual(report['checked_local_links'],2)
   self.assertEqual(report['missing_local_links'],[{'source':'es/index.html','href':'missing.html','target':'es/missing.html'}])
   self.assertEqual(report['status'],'needs_attention')

 def test_clean_site_passes(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);(root/'index.html').write_text('<title>Home</title><meta name="description" content="desc"><link rel="canonical" href="https://example.test/">')
   self.assertEqual(audit(root)['status'],'pass')

if __name__=='__main__':unittest.main()
