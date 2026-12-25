import unittest
from scripts.claudia_workloop import filter_unqueued, lead_query_path, filter_local_candidates

class QueueSmokeTest(unittest.TestCase):
 def test_queue_query_excludes_leads_older_than_window(self):
  query=lead_query_path('2026-11-24T00:00:00+00:00')
  self.assertIn('status=in.(new,researching)',query)
  self.assertIn('discovered_at=gte.2026-11-24T00%3A00%3A00%2B00%3A00',query)
  self.assertIn('order=discovered_at.desc',query)

 def test_locality_filter_excludes_national_and_opinion_items(self):
  leads=[
   {"id":"local","title":"I-75 crash in Bradley County - Local 3 News","source_name":"Google News regional traffic"},
   {"id":"national","title":"Cowboys owner comments on kickoffs","source_name":"NewsBreak"},
   {"id":"opinion","title":"Opinion: When Democrats ignore democracy","source_name":"Chattanooga Times Free Press Local"},
  ]
  eligible,excluded=filter_local_candidates(leads)
  self.assertEqual([x["id"] for x in eligible],["local"])
  self.assertEqual({x[0]["id"] for x in excluded},{"national","opinion"})
 def test_source_date_filter_excludes_stale_publisher_items(self):
  import datetime
  cutoff=datetime.datetime(2026,11,25,tzinfo=datetime.timezone.utc)
  leads=[
   {"id":"fresh","title":"I-75 crash in Bradley County","published":"Thu, 24 Dec 2026 08:00:00 GMT"},
   {"id":"stale","title":"Hamilton County Most Wanted List","published":"Thu, 02 Dec 2021 08:00:00 GMT"},
  ]
  eligible,excluded=filter_local_candidates(leads,cutoff)
  self.assertEqual([x["id"] for x in eligible],["fresh"])
  self.assertEqual(excluded[0][0]["id"],"stale")
  self.assertIn("source publication date",excluded[0][1])
 def test_direct_script_directory_import(self):
  import os, subprocess, sys
  script_dir=os.path.dirname(os.path.abspath(__file__))
  result=subprocess.run([sys.executable,'-c','import claudia_workloop; assert callable(claudia_workloop.main)'],cwd=script_dir,capture_output=True,text=True)
  self.assertEqual(result.returncode,0,result.stderr)
 def test_module_import(self):
  import scripts.claudia_workloop as module
  self.assertTrue(callable(module.main))

 def test_skips_existing_and_duplicate_leads(self):
  leads=[{"id":"a"},{"id":"b"},{"id":"a"},{"id":"c"}]
  self.assertEqual(filter_unqueued(leads,{"b"}),[{"id":"a"},{"id":"c"}])

 def test_empty_lead_ids_are_skipped(self):
  self.assertEqual(filter_unqueued([{"id":None},{"title":"no id"}],set()),[])

if __name__=="__main__":unittest.main()
