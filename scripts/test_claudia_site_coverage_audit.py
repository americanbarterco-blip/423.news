import tempfile, unittest
from pathlib import Path
from scripts.claudia_site_coverage_audit import audit, classify_link, resolve_target, read_internal_rewrites

class CoverageAuditTests(unittest.TestCase):
 def test_hash_routes_and_external_links_ignored(self):
  self.assertIsNone(classify_link('#/news'))
  self.assertIsNone(classify_link('https://example.org'))
  self.assertEqual(classify_link('/about.html'),'/about.html')

 def test_clean_url_rewrite_resolves_to_existing_file(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);(root/'index.html').write_text('<title>Home</title><meta name="description" content="desc"><link rel="canonical" href="https://example.test/"><a href="/news">news</a>')
   (root/'news.html').write_text('<title>News</title>')
   (root/'_redirects').write_text('/news /news.html 200\\n')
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
   (root/'_redirects').write_text('/old /areas 301\\n/areas /areas.html 200\\n')
   report=audit(root)
   self.assertEqual(report['missing_local_links'],[{'href':'/perks','target':'perks'}])
   self.assertEqual(report['checked_local_links'],1)

 def test_clean_site_passes(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);(root/'index.html').write_text('<title>Home</title><meta name="description" content="desc"><link rel="canonical" href="https://example.test/">')
   self.assertEqual(audit(root)['status'],'pass')

if __name__=='__main__':unittest.main()
