import unittest
from scripts.claudia_workloop import filter_unqueued, lead_query_path, filter_local_candidates, chunks, is_conflict_error, dedupe_local_candidates, lead_task_priority

class QueueSmokeTest(unittest.TestCase):
 def test_queue_query_excludes_leads_older_than_window(self):
  query=lead_query_path('2026-11-24T00:00:00+00:00')
  self.assertIn('status=in.(new,researching)',query)
  self.assertIn('discovered_at=gte.2026-11-24T00%3A00%3A00%2B00%3A00',query)
  self.assertIn('order=discovered_at.desc,id.asc',query)
  self.assertIn('limit=1000&offset=0',query)

 def test_fetch_recent_leads_reads_every_page(self):
  from unittest.mock import patch
  from scripts.claudia_workloop import fetch_recent_leads
  pages=['[{"id":"a"},{"id":"b"}]','[{"id":"c"}]']
  with patch("scripts.claudia_workloop.api",side_effect=[(200,pages[0]),(200,pages[1])]) as request:
   rows=fetch_recent_leads("https://db.example","key","2026-12-01T00:00:00+00:00",page_size=2)
  self.assertEqual([row["id"] for row in rows],["a","b","c"])
  self.assertIn("limit=2&offset=0",request.call_args_list[0].args[2])
  self.assertIn("limit=2&offset=2",request.call_args_list[1].args[2])

 def test_locality_filter_excludes_national_and_opinion_items(self):
  leads=[
   {"id":"local","title":"I-75 crash in Bradley County - Local 3 News","source_name":"Google News regional traffic"},
   {"id":"national","title":"Cowboys owner comments on kickoffs","source_name":"NewsBreak"},
   {"id":"opinion","title":"Opinion: When Democrats ignore democracy","source_name":"Chattanooga Times Free Press Local"},
  ]
  eligible,excluded=filter_local_candidates(leads)
  self.assertEqual([x["id"] for x in eligible],["local"])
  self.assertEqual({x[0]["id"] for x in excluded},{"national","opinion"})
 def test_same_day_cross_source_duplicates_keep_direct_publisher(self):
  rows=[
   {"id":"google","title":"Chattanooga Police respond to fight at Hamilton Place - WTVC","url":"https://news.google.com/rss/articles/abc","source_name":"Google News Chattanooga","summary":"short","published":"Wed, 23 Dec 2026 18:21:43 GMT","discovered_at":"2026-12-23T19:00:00+00:00"},
   {"id":"direct","title":"Chattanooga Police respond to fight at Hamilton Place","url":"https://newschannel9.com/news/local/hamilton-place-fight","source_name":"WTVC Local","summary":"A longer direct publisher report with the same story details.","published":"Wed, 23 Dec 2026 18:24:32 GMT","discovered_at":"2026-12-23T19:01:00+00:00"},
   {"id":"nextday","title":"Chattanooga Police respond to fight at Hamilton Place","url":"https://newschannel9.com/news/local/hamilton-place-fight-update","source_name":"WTVC Local","summary":"Next-day update.","published":"Thu, 24 Dec 2026 09:00:00 GMT","discovered_at":"2026-12-24T09:01:00+00:00"},
  ]
  kept,duplicates=dedupe_local_candidates(rows)
  self.assertEqual({row["id"] for row in kept},{"direct","nextday"})
  self.assertEqual([(row["id"],primary["id"]) for row,primary in duplicates],[("google","direct")])

 def test_undated_same_day_duplicates_use_discovery_day(self):
  rows=[
   {"id":"a","title":"Bradley County announces community park update","url":"https://news.google.com/rss/articles/a","published":None,"discovered_at":"2026-12-24T10:00:00+00:00"},
   {"id":"b","title":"Bradley County announces community park update","url":"https://county.example/park","published":None,"discovered_at":"2026-12-24T11:00:00+00:00"},
  ]
  kept,duplicates=dedupe_local_candidates(rows)
  self.assertEqual(len(kept),1)
  self.assertEqual(len(duplicates),1)

 def test_public_safety_leads_receive_higher_research_priority(self):
  crash={"title":"I-75 crash in Bradley County closes northbound lane","summary":"Traffic collision and road closure."}
  community={"title":"Bradley County community garden opens for residents","summary":"Community volunteers open a garden."}
  self.assertGreater(lead_task_priority(crash),lead_task_priority(community))
  self.assertGreaterEqual(lead_task_priority(crash),60)
  self.assertLessEqual(lead_task_priority(crash),100)

 def test_source_date_filter_excludes_stale_publisher_items(self):
  import datetime
  cutoff=datetime.datetime(2026,11,25,tzinfo=datetime.timezone.utc)
  leads=[
   {"id":"fresh","title":"I-75 crash in Bradley County","published":"Thu, 24 Dec 2026 08:00:00 GMT"},
   {"id":"stale","title":"Hamilton County Most Wanted List","published":"Thu, 02 Dec 2021 08:00:00 GMT"},
   {"id":"stale_iso","title":"Old Hamilton County notice","published":"2021-12-02T08:00:00+00:00"},
  ]
  eligible,excluded=filter_local_candidates(leads,cutoff)
  self.assertEqual([x["id"] for x in eligible],["fresh"])
  self.assertEqual({x[0]["id"] for x in excluded},{"stale","stale_iso"})
  self.assertTrue(all("source publication date" in x[1] for x in excluded))
 def test_direct_script_directory_import(self):
  import os, subprocess, sys
  script_dir=os.path.dirname(os.path.abspath(__file__))
  result=subprocess.run([sys.executable,'-c','import claudia_workloop; assert callable(claudia_workloop.main)'],cwd=script_dir,capture_output=True,text=True)
  self.assertEqual(result.returncode,0,result.stderr)
 def test_module_import(self):
  import scripts.claudia_workloop as module
  self.assertTrue(callable(module.main))

 def test_conflict_detection_recognizes_urllib_409(self):
  import urllib.error
  error=urllib.error.HTTPError("https://example.test",409,"Conflict",None,None)
  self.assertTrue(is_conflict_error(error))
  self.assertFalse(is_conflict_error(RuntimeError("connection reset")))

 def test_chunks_bound_bulk_database_requests(self):
  groups=list(chunks(list(range(205)),100))
  self.assertEqual([len(group) for group in groups],[100,100,5])
  self.assertEqual(sum(len(group) for group in groups),205)
 def test_skips_existing_and_duplicate_leads(self):
  leads=[{"id":"a"},{"id":"b"},{"id":"a"},{"id":"c"}]
  self.assertEqual(filter_unqueued(leads,{"b"}),[{"id":"a"},{"id":"c"}])

 def test_empty_lead_ids_are_skipped(self):
  self.assertEqual(filter_unqueued([{"id":None},{"title":"no id"}],set()),[])

if __name__=="__main__":unittest.main()
