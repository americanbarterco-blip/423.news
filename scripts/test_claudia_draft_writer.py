import os
import json
import unittest
from unittest.mock import patch
import io
import urllib.error
from scripts.claudia_draft_writer import source_image_policy, domain, distinct_domains, eligible_evidence, parse_model_json, source_list, leads_with_evidence, region_profile, classify_content, is_duplicate_title, requires_strong_verification, source_evidence_is_substantive as _source_evidence_is_substantive, draft_meets_minimum_words as _draft_meets_minimum_words, source_date_is_known as _source_date_is_known, openai_json, lead_queue_path, outside_coverage_reason, save_verification_attempt_best_effort, save_verification_attempt

_copy_patch=None
_fetch_patch=None
_gate_patches=[]
def setUpModule():
    global _copy_patch,_fetch_patch,_gate_patches
    _copy_patch=patch("scripts.claudia_draft_writer.acquire_and_copy",return_value=None)
    _copy_patch.start()
    _fetch_patch=patch("scripts.claudia_draft_writer.fetch_article",return_value=None)
    _fetch_patch.start()
    # Publishing-flow tests isolate their target behavior; the gates have dedicated unit tests below.
    _gate_patches=[
        patch("scripts.claudia_draft_writer.source_evidence_is_substantive",return_value=True),
        patch("scripts.claudia_draft_writer.draft_meets_minimum_words",return_value=True),
        patch("scripts.claudia_draft_writer.source_date_is_known",return_value=True),
    ]
    for item in _gate_patches:item.start()
def tearDownModule():
    _copy_patch.stop()
    _fetch_patch.stop()
    for item in _gate_patches:item.stop()

class ClaudiaAutoPublisherTests(unittest.TestCase):

    def test_publisher_image_policy_restores_credited_default_and_keeps_strict_opt_in(self):
        with patch.dict("os.environ",{"CLAUDIA_SOURCE_IMAGE_POLICY":""},clear=False):
            self.assertEqual(source_image_policy(),"credited")
        with patch.dict("os.environ",{"CLAUDIA_SOURCE_IMAGE_POLICY":"licensed"},clear=False):
            self.assertEqual(source_image_policy(),"licensed")

    @patch("scripts.claudia_draft_writer.urllib.request.urlopen")
    def test_cloudflare_writer_request_uses_supported_completion_limit(self,mock_open):
        class Response:
            status=200
            def __enter__(self): return self
            def __exit__(self,*args): return False
            def read(self):
                return json.dumps({"choices":[{"message":{"content":json.dumps({"ok":True})}}]}).encode()
        mock_open.return_value=Response()
        result=openai_json("@cf/zai-org/glm-4.7-flash","token",[{"role":"user","content":"Return JSON."}],0.2,"https://ai.example/v1")
        request=mock_open.call_args.args[0]
        payload=json.loads(request.data)
        self.assertEqual(result,{"ok":True})
        self.assertEqual(request.full_url,"https://ai.example/v1/chat/completions")
        self.assertEqual(payload["max_completion_tokens"],4096)
        self.assertEqual(payload["chat_template_kwargs"],{"enable_thinking":False})

    @patch("scripts.claudia_draft_writer.urllib.request.urlopen")
    def test_cloudflare_http_400_exposes_provider_error_body(self,mock_open):
        mock_open.side_effect=urllib.error.HTTPError(
            "https://ai.example/v1/chat/completions",400,"Bad Request",{},
            io.BytesIO(b'{"error":{"message":"invalid completion parameter"}}'))
        with self.assertRaisesRegex(RuntimeError,"invalid completion parameter"):
            openai_json("@cf/zai-org/glm-4.7-flash","token",[{"role":"user","content":"Return JSON."}],0.2,"https://ai.example/v1")

    def test_writer_queue_prioritizes_recent_leads_within_30_days(self):
        query=lead_queue_path('2026-11-24T00:00:00+00:00',8)
        self.assertIn('discovered_at=gte.2026-11-24T00%3A00%3A00%2B00%3A00',query)
        self.assertIn('order=discovered_at.desc,reviewed_at.asc.nullsfirst',query)
        self.assertTrue(query.endswith('limit=8'))
    def test_423_coverage_gate_requires_geographic_evidence_not_publisher_name(self):
        local=region_profile({"title":"I-75 crash in Bradley County - Local 3 News","source_name":"Google News regional highway incidents"})
        national=region_profile({"title":"Ford recalls 343,000 Mustangs over potential passenger air bag defect","source_name":"Local 3 News - Google News Discovery"})
        opinion={"title":"Opinion: When Democrats ignore democracy","source_name":"Chattanooga Times Free Press Local"}
        self.assertEqual(local["coverage_tier"],"priority_county")
        self.assertEqual(national["coverage_tier"],"outside_area")
        self.assertIn("geographic connection",outside_coverage_reason({"title":"Ford recalls 343,000 Mustangs","source_name":"Local 3 News"},national))
        self.assertIn("opinion/editorial",outside_coverage_reason(opinion,classify_content(opinion)))
    @patch('scripts.claudia_draft_writer.api')
    def test_verification_audit_uses_allowed_decision_memory_kind(self,mock_api):
        mock_api.side_effect=[(200,'[]'),(201,'{}')]
        save_verification_attempt('https://db.example','key',{"id":"lead-1","title":"Local story"},{"passed":True,"confidence":0.95,"result":{"reason":"supported"}},False)
        get_path=mock_api.call_args_list[0].args[2]
        post_call=mock_api.call_args_list[1]
        self.assertIn('kind=eq.decision',get_path)
        self.assertEqual(json.loads(post_call.args[4])["kind"],"decision")
        self.assertIn('verification_attempt',json.loads(post_call.args[4])["tags"])

    @patch('scripts.claudia_draft_writer.save_verification_attempt',side_effect=RuntimeError('memory insert rejected'))
    def test_verification_memory_log_failure_does_not_block_result(self,mock_save):
        result={"passed":True,"confidence":0.97,"result":{"reason":"supported"}}
        self.assertFalse(save_verification_attempt_best_effort('https://db.example','key',{"id":"lead"},result,False))
        mock_save.assert_called_once()
    def test_bradley_and_polk_tie_for_top_priority_with_hamilton_second(self):
        polk = region_profile({"title":"Polk County commission meeting","summary":""})
        bradley = region_profile({"title":"Bradley County school board","summary":""})
        hamilton = region_profile({"title":"Hamilton County Schools","summary":""})
        self.assertEqual(polk["location_priority"], bradley["location_priority"])
        self.assertGreater(bradley["location_priority"], hamilton["location_priority"])
        self.assertGreater(polk["location_priority"], hamilton["location_priority"])
        self.assertEqual(region_profile({"title":"Rhea County road project","summary":""})["county"], "Rhea")
        self.assertEqual(region_profile({"title":"Grundy County meeting","summary":""})["county"], "Grundy")

    def test_county_classifier_does_not_infer_from_publisher_name(self):
        self.assertEqual(region_profile({"title":"Bristol holiday open house","summary":"Bristol Herald Courier reports this story"})["coverage_tier"], "outside_area")

    def test_sensitive_and_urgent_leads_always_require_strong_verification(self):
        self.assertTrue(requires_strong_verification({"title":"Fire crews respond to a house fire","summary":""}, []))
        self.assertTrue(requires_strong_verification({"title":"Missing person search continues","summary":""}, []))
        self.assertFalse(requires_strong_verification({"title":"County announces new library hours","summary":""}, []))

    def test_duplicate_detection_catches_exact_and_near_duplicate_headlines(self):
        existing=["Eight grants approved for Hurricane Helene projects in Unicoi County"]
        self.assertTrue(is_duplicate_title("Eight grants approved for Hurricane Helene projects in Unicoi County", existing))
        self.assertTrue(is_duplicate_title("Eight grants approved for Hurricane Helene projects in Unicoi County!", existing))
        self.assertFalse(is_duplicate_title("Polk County schools announce new calendar", existing))

    def test_domain_normalizes_www(self):
        self.assertEqual(domain("https://www.example.com/path"), "example.com")

    def test_evidence_filter_allows_single_source_for_onboarding(self):
        one=[{"evidence_type":"source","url":"https://a.com/x","excerpt":"x"}]
        self.assertEqual(len(eligible_evidence(one)),1)
        self.assertEqual(len(eligible_evidence(one,min_domains=2)),0)

    def test_evidence_filter_accepts_two_domains_after_onboarding(self):
        two=[{"evidence_type":"source","url":"https://a.com/x","excerpt":"x"},
             {"evidence_type":"corroboration","url":"https://b.org/y","excerpt":"y"}]
        self.assertEqual(len(eligible_evidence(two,min_domains=2)),2)
        self.assertEqual(len(distinct_domains(two)),2)

    def test_rejects_ineligible_evidence_types(self):
        items=[{"evidence_type":"media","url":"https://a.com","excerpt":"image"}]
        self.assertEqual(eligible_evidence(items),[])

    def test_claudia_editorial_length_guidance_sets_a_minimum(self):
        from scripts.claudia_draft_writer import build_prompt
        prompt=build_prompt({"title":"Road closure update","summary":"Officials announced a closure."},
            [{"source_name":"County","url":"https://county.example","excerpt":"The road closes Monday."}],
            {"section":"news","topic":"traffic"})
        self.assertIn("at least 121 substantive article-body words",prompt)
        self.assertIn("standard standalone report should normally aim for 350-650 words",prompt)
        self.assertIn("leave the lead in automated research and retry",prompt)



    @patch("scripts.claudia_draft_writer.api",return_value=(200,"[]"))
    def test_existing_post_lookup_ignores_rejected_records(self,mocked_api):
        from scripts.claudia_draft_writer import existing_post
        self.assertIsNone(existing_post("https://db.example","service-key","lead-123"))
        path=mocked_api.call_args.args[2]
        self.assertIn("status=eq.published",path)

    def test_published_story_word_floor_excludes_source_boilerplate(self):
        self.assertFalse(_draft_meets_minimum_words("word " * 120 + "\n\n### Sources\n- [Source](https://example.com)"))
        self.assertTrue(_draft_meets_minimum_words("word " * 121 + "\n\n### Sources\n- [Source](https://example.com)"))

    def test_source_quality_requires_direct_substantive_publisher_text(self):
        long_excerpt="A detailed publisher report with verified facts about the event, location, timeline, agencies involved, and confirmed next steps for the community. " * 2
        self.assertFalse(_source_evidence_is_substantive([{"url":"https://news.google.com/rss/articles/abc","excerpt":long_excerpt}]))
        self.assertFalse(_source_evidence_is_substantive([{"url":"https://www.facebook.com/higginsfuneral/","excerpt":"Higgins Funeral Home of Benton | Benton TN"}]))
        self.assertTrue(_source_evidence_is_substantive([{"url":"https://publisher.example/story","excerpt":long_excerpt}]))

    @patch("scripts.claudia_draft_writer.fetch_article")
    def test_undated_direct_source_is_enriched_with_publisher_date(self,mock_fetch):
        from scripts.claudia_draft_writer import enrich_google_news_lead
        mock_fetch.return_value={"published":"2026-12-24T20:43:10Z","canonical_url":"https://publisher.example/current-story","text":"A direct publisher article with enough readable text to establish the source and date. "*4}
        lead={"id":"date-lookup-1","title":"Current local update","url":"https://publisher.example/current-story","published":None,"source_name":"Publisher"}
        updated,evidence,article=enrich_google_news_lead(lead,[])
        self.assertEqual(updated["published"],"2026-12-24T20:43:10Z")
        self.assertTrue(evidence)
        self.assertEqual(evidence[0]["url"],"https://publisher.example/current-story")
        self.assertIsNotNone(article)

    def test_source_date_is_required_for_current_news(self):
        self.assertFalse(_source_date_is_known({"published":None},None))
        self.assertTrue(_source_date_is_known({"published":"Thu, 24 Dec 2026 20:43:10 GMT"},None))
        self.assertTrue(_source_date_is_known({"published":None},{"published":"2026-12-24T20:43:10Z"}))

    def test_stale_feed_date_is_rejected(self):
        from scripts.claudia_draft_writer import stale_source_reason
        self.assertIn("days old",stale_source_reason({"published":"Tue, 07 Nov 2023 08:00:00 GMT"}))
        self.assertEqual(stale_source_reason({"published":"2026-12-20T12:00:00Z"}),"")

    def test_editorial_content_type_metadata_does_not_gate_publication(self):
        from scripts.claudia_draft_writer import article_word_count, editorial_content_type
        brief=" ".join(["Verified update."]*35)
        report=" ".join(["Verified local reporting with useful sourced context."]*80)
        self.assertGreater(article_word_count(report),article_word_count(brief))
        self.assertEqual(editorial_content_type(brief)["type"],"brief")
        self.assertEqual(editorial_content_type(report)["type"],"standard_report")

    def test_model_json_validation(self):
        good={"title":"Title","summary":"Summary","body_markdown":"Body","editor_notes":"Check"}
        self.assertEqual(parse_model_json(json.dumps(good))["title"],"Title")
        with self.assertRaises((ValueError,json.JSONDecodeError)):
            parse_model_json('{"title":"only"}')

    def test_prompt_contains_newsroom_quality_standards(self):
        from scripts.claudia_draft_writer import build_prompt
        lead={"title":"Council approves project","summary":"Council voted."}
        evidence=[{"source_name":"Official source","url":"https://city.example/page","excerpt":"Council voted 4-1."}]
        prompt=build_prompt(lead,evidence,{"section":"government","topic":"government"},["Attribute claims clearly"])
        self.assertIn("APEX CLAUDIA — NEWSROOM INTELLIGENCE STANDARD",prompt)
        self.assertIn("Cross-check important claims against independent primary sources",prompt)
        self.assertIn("do not describe, request or invent images",prompt)
        for phrase in ("Coverage priority: Bradley and Polk Counties are tied for first","Provisional geographic match","Do not manufacture a county connection","verified connection to the 423 coverage area","accurate, specific headline","fact-first","Synthesize evidence across sources","Do not invent quotes","topic-neutral","FLAG-FEEDBACK LESSONS"):
            self.assertIn(phrase,prompt)

    @patch("scripts.claudia_draft_writer.api")
    def test_flag_lead_dismisses_only_that_item_and_keeps_audit_note(self,mocked_api):
        from scripts.claudia_draft_writer import flag_lead
        flag_lead("https://db.example","service-key",{"id":"lead-1","title":"Unverified claim","notes":"prior note"},"No independent corroboration")
        args=mocked_api.call_args.args
        self.assertEqual(args[2],"rest/v1/claudia_story_leads?id=eq.lead-1")
        self.assertEqual(args[3],"PATCH")
        patch=json.loads(args[4].decode())
        self.assertEqual(patch["status"],"dismissed")
        self.assertIn("CLAUDIA_AUTO_FLAGGED",patch["notes"])
        self.assertIn("prior note",patch["notes"])

    @patch("scripts.claudia_draft_writer.fetch_feature_image_details", side_effect=LookupError("no image"))
    @patch("scripts.claudia_draft_writer.robots_allowed", return_value=True)
    @patch("scripts.claudia_draft_writer.approved_media_rows", return_value=[])
    @patch("scripts.claudia_draft_writer.match_library_image",return_value=None)
    @patch("scripts.claudia_draft_writer.api")
    def test_missing_original_image_does_not_block_editorial_preview_publication(self,mocked_api,mocked_library,mocked_media,mocked_robots,mocked_image):
        from scripts.claudia_draft_writer import process_lead
        mocked_api.side_effect=[(200,"[]"),(200,"[]"),(200,"[]"),(200,"[]"),(201,"[]"),(204,"")]
        lead={"id":"lead-2","title":"Unverified item","summary":"A source says a new project was announced.","url":"https://source.example/item","source_name":"Example News"}
        result=process_lead("https://db.example","service-key"," ","",lead,{"section":"news","topic":"general"})
        self.assertTrue(result)
        self.assertEqual(mocked_image.call_count,3)
        post=next(call for call in mocked_api.call_args_list if call.args[2]=="rest/v1/news_posts" and call.args[3]=="POST")
        row=json.loads(post.args[4].decode())
        self.assertNotIn("image_url",row)
        self.assertIn("Image note:",row["body"])
        lead_update=json.loads(mocked_api.call_args_list[-1].args[4].decode())
        self.assertEqual(lead_update["status"],"researching")
        self.assertIn("CLAUDIA_IMAGE_RETRY_COUNT:1",lead_update["notes"])

    @patch("scripts.claudia_draft_writer.fetch_feature_image_details", side_effect=LookupError("publisher image missing"))
    @patch("scripts.claudia_draft_writer.approved_media_rows", return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed", return_value=True)
    @patch("scripts.claudia_draft_writer.match_library_image",return_value=None)
    @patch("scripts.claudia_draft_writer.api")
    def test_legacy_published_photos_post_without_image_is_left_published(self,mocked_api,mocked_library,mocked_robots,mocked_media,mocked_image):
        from scripts.claudia_draft_writer import process_lead
        calls=[]
        def api_side_effect(base,key,path,method="GET",body=None,prefer=None):
            calls.append((path,method,body))
            if path.startswith("rest/v1/news_posts?slug="):
                return 200,json.dumps([{"id":"post-legacy-1","slug":"claudia-auto-legacy-1",
                    "title":"PHOTOS: Snow falls across East Tennessee","status":"published","image_url":None,
                    "body":"Original published story copy.","section":"news","topic":"weather"}])
            if path.startswith("rest/v1/claudia_story_evidence?"):
                return 200,"[]"
            if path.startswith("rest/v1/claudia_story_drafts?"):
                return 200,"[]"
            return 204,""
        mocked_api.side_effect=api_side_effect
        lead={"id":"legacy-1","title":"PHOTOS: Snow falls across East Tennessee",
              "summary":"Snow fell across the region.","url":"https://publisher.example/snow",
              "source_name":"Publisher"}
        result=process_lead("https://db.example","service-key","","",lead,{"section":"news","topic":"weather"})
        self.assertTrue(result)
        self.assertTrue(any(path=="rest/v1/news_posts?id=eq.post-legacy-1" and method=="PATCH" for path,method,_ in calls))
        patched_post=next(json.loads(body.decode()) for path,method,body in calls if path=="rest/v1/news_posts?id=eq.post-legacy-1" and method=="PATCH")
        self.assertIn("Original published story copy.",patched_post["body"])
        lead_update=next(json.loads(body.decode()) for path,method,body in calls if path.startswith("rest/v1/claudia_story_leads") and method=="PATCH")
        self.assertEqual(lead_update["status"],"researching")
        self.assertIn("CLAUDIA_IMAGE_RETRY_COUNT:1",lead_update["notes"])
        self.assertFalse(any(path=="rest/v1/claudia_story_drafts" and method=="POST" for path,method,_ in calls))

    @patch("scripts.claudia_draft_writer.fetch_feature_image_details", side_effect=LookupError("publisher image missing"))
    @patch("scripts.claudia_draft_writer.approved_media_rows", return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed", return_value=True)
    @patch("scripts.claudia_draft_writer.api")
    def test_photos_headline_can_publish_without_a_photograph_in_editorial_preview(self,mocked_api,mocked_robots,mocked_media,mocked_image):
        from scripts.claudia_draft_writer import process_lead
        mocked_api.side_effect=[(200,"[]"),(200,"[]"),(200,"[]"),(200,"[]"),(201,"[]"),(204,"")]
        lead={"id":"photos-story-1","title":"PHOTOS: Snow falls across East Tennessee","summary":"Snow fell across the region.","url":"https://publisher.example/snow","source_name":"Publisher"}
        result=process_lead("https://db.example","service-key","","",lead,{"section":"news","topic":"weather"})
        self.assertTrue(result)
        post=next(call for call in mocked_api.call_args_list if call.args[2]=="rest/v1/news_posts" and call.args[3]=="POST")
        row=json.loads(post.args[4].decode())
        self.assertEqual(row["title"],"PHOTOS: Snow falls across East Tennessee")
        self.assertNotIn("image_url",row)
        self.assertIn("Image note:",row["body"])

    @patch("scripts.claudia_draft_writer.verify_article",return_value={"passed":False,"confidence":0.4,"result":{"reason":"invented detail","unsupported_claims":["commissioner attended"]}})
    @patch("scripts.claudia_draft_writer.call_openai",return_value={"title":"Arrests","summary":"s","body_markdown":"Seven men were arrested."})
    @patch("scripts.claudia_draft_writer.api")
    @patch.dict("os.environ",{"CLAUDIA_FACT_CHECK":"1"})
    def test_failed_factcheck_on_high_risk_story_publishes_attributed_brief_without_editor_hold(self,mocked_api,mocked_call,mocked_verify):
        from scripts.claudia_draft_writer import process_lead
        def side(base,key,path,method="GET",body=None,prefer=None):
            if path.startswith("rest/v1/claudia_story_evidence?"):return 200,json.dumps([{"evidence_type":"source","url":"https://pub.example/a","source_name":"Pub","excerpt":"Seven men were arrested in a predator operation."}])
            if method=="GET":return 200,"[]"
            return 204,""
        mocked_api.side_effect=side
        lead={"id":"crime-1","title":"Seven arrested in Bristol operation","summary":"Seven men arrested.","url":"https://pub.example/a","source_name":"Pub"}
        result=process_lead("https://db.example","k","ai-key","model",lead,{"section":"news","topic":"crime"},None,"https://ai.example/v1")
        self.assertEqual(result,"published_new")
        posts=[call for call in mocked_api.call_args_list if call.args[2]=="rest/v1/news_posts" and len(call.args)>3 and call.args[3]=="POST"]
        row=json.loads(posts[0].args[4].decode())
        row=row[0] if isinstance(row,list) else row
        self.assertIn("Source-attributed developing report",row["body"])
        self.assertNotIn("Seven men were arrested.",row["body"])
        self.assertFalse(any(call.args[2]=="rest/v1/claudia_story_drafts" and len(call.args)>3 and call.args[3]=="POST" for call in mocked_api.call_args_list))
        self.assertEqual(mocked_call.call_count,5)  # first draft plus four rewrites

    @patch.dict("os.environ",{"CLAUDIA_FACT_CHECK":"1"})
    @patch("scripts.claudia_draft_writer.fetch_feature_image_details",side_effect=LookupError("none"))
    @patch("scripts.claudia_draft_writer.approved_media_rows",return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed",return_value=True)
    @patch("scripts.claudia_draft_writer.verify_article",return_value={"passed":False,"confidence":0.4,"result":{"reason":"invented detail","unsupported_claims":["commissioner attended"]}})
    @patch("scripts.claudia_draft_writer.call_openai",return_value={"title":"Library hours","summary":"s","body_markdown":"The commissioner attended. The library will open at nine."})
    @patch("scripts.claudia_draft_writer.api")
    def test_failed_factcheck_publishes_safe_brief_when_check_enabled(self,mocked_api,mocked_call,mocked_verify,mocked_robots,mocked_media,mocked_image):
        from scripts.claudia_draft_writer import process_lead
        def side(base,key,path,method="GET",body=None,prefer=None):
            if path.startswith("rest/v1/claudia_story_evidence?"):return 200,json.dumps([{"evidence_type":"source","url":"https://pub.example/a","source_name":"Pub","excerpt":"The library announced updated opening hours."}])
            if method=="GET":return 200,"[]"
            return 201,"[]"
        mocked_api.side_effect=side
        lead={"id":"routine-2","title":"Library announces updated hours","summary":"New opening hours were announced.","url":"https://pub.example/a","source_name":"Pub"}
        result=process_lead("https://db.example","k","ai-key","model",lead,{"section":"news","topic":"crime"},None,"https://ai.example/v1")
        self.assertTrue(result)
        posts=[c for c in mocked_api.call_args_list if c.args[2]=="rest/v1/news_posts" and len(c.args)>3 and c.args[3]=="POST"]
        self.assertEqual(len(posts),1)
        body=json.loads(posts[0].args[4].decode())["body"]
        self.assertNotIn("commissioner attended",body)
        self.assertIn("Developing",body)

    @patch("scripts.claudia_draft_writer.fetch_feature_image_details",side_effect=LookupError("none"))
    @patch("scripts.claudia_draft_writer.approved_media_rows",return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed",return_value=True)
    @patch("scripts.claudia_draft_writer.verify_article",return_value={"passed":True,"confidence":0.99,"result":{}})
    @patch("scripts.claudia_draft_writer.call_openai",return_value={"title":"Library hours","summary":"s","body_markdown":"The library will open at nine."})
    @patch("scripts.claudia_draft_writer.api")
    def test_default_runs_factcheck_and_publishes_verified_ai_article(self,mocked_api,mocked_call,mocked_verify,mocked_robots,mocked_media,mocked_image):
        from scripts.claudia_draft_writer import process_lead
        def side(base,key,path,method="GET",body=None,prefer=None):
            if path.startswith("rest/v1/claudia_story_evidence?"):return 200,json.dumps([{"evidence_type":"source","url":"https://pub.example/a","source_name":"Pub","excerpt":"The library announced updated opening hours."}])
            if method=="GET":return 200,"[]"
            return 201,"[]"
        mocked_api.side_effect=side
        lead={"id":"routine-3","title":"Library hours announced","summary":"New hours announced.","url":"https://pub.example/a","source_name":"Pub"}
        self.assertTrue(process_lead("https://db.example","k","ai-key","model",lead,{"section":"news","topic":"crime"},None,"https://ai.example/v1"))
        mocked_verify.assert_called_once()
        posts=[c for c in mocked_api.call_args_list if c.args[2]=="rest/v1/news_posts" and len(c.args)>3 and c.args[3]=="POST"]
        self.assertIn("The library will open at nine.",json.loads(posts[0].args[4].decode())["body"])

    def _library_run(self,title,summary,body):
        from scripts.claudia_draft_writer import process_lead
        with patch("scripts.claudia_draft_writer.fetch_feature_image_details",side_effect=LookupError("none")), \
             patch("scripts.claudia_draft_writer.approved_media_rows",return_value=[]), \
             patch("scripts.claudia_draft_writer.robots_allowed",return_value=True), \
             patch("scripts.claudia_draft_writer.validate_image_url",side_effect=lambda v:v), \
             patch("scripts.claudia_draft_writer.rehost_image",return_value="https://db.example/storage/v1/object/public/claudia-source-images/img-1-library/illustration.jpg"), \
             patch("scripts.claudia_draft_writer.verify_public_article_image",return_value=(True,"ok")), \
             patch("scripts.claudia_draft_writer.verify_article",return_value={"passed":True,"confidence":0.99,"result":{}}), \
             patch("scripts.claudia_draft_writer.call_openai",return_value={"title":title,"summary":summary,"body_markdown":body}), \
             patch("scripts.claudia_draft_writer.api") as mocked_api:
            def side(base,key,path,method="GET",body=None,prefer=None):
                if path.startswith("rest/v1/claudia_story_evidence?"):return 200,json.dumps([{"evidence_type":"source","url":"https://pub.example/a","source_name":"Pub","excerpt":body_text}])
                if method=="GET":return 200,"[]"
                return 201,"[]"
            body_text=body
            mocked_api.side_effect=side
            lead={"id":"img-1","title":title,"summary":summary,"url":"https://pub.example/a","source_name":"Pub"}
            self.assertTrue(process_lead("https://db.example","k","ai-key","model",lead,{"section":"news","topic":None},None,"https://ai.example/v1"))
            posts=[c for c in mocked_api.call_args_list if c.args[2]=="rest/v1/news_posts" and len(c.args)>3 and c.args[3]=="POST"]
            return json.loads(posts[0].args[4].decode())

    def test_timed_runs_are_not_skipped_with_the_tests_job(self):
        path=os.path.join(os.path.dirname(__file__),"..",".github","workflows","claudia-story-discovery.yml")
        with open(path,encoding="utf-8") as f:
            job=f.read().split("  scheduled-discovery:",1)[1].split("    steps:",1)[0]
        self.assertIn("!cancelled() && needs.tests.result != 'failure'",job)

    def test_matching_library_image_is_used_when_no_original(self):
        row=self._library_run("Seven men arrested in Bristol predator operation","Police arrested seven men.","Police arrested seven men.")
        self.assertIn("/assets/story-scenes/",row["image_url"])
        self.assertIn("Illustrative image",row["body"])
        self.assertNotIn("Original image source",row["body"])

    def test_no_library_image_when_nothing_matches_the_story(self):
        row=self._library_run("Systems upgrade planned at Bahrain train station","Details were released Tuesday.","Details were released Tuesday.")
        self.assertNotIn("image_url",row)

    @patch("scripts.claudia_draft_writer.verify_public_article_image",return_value=(False,"no story-image element"))
    @patch("scripts.claudia_draft_writer.fetch_feature_image_details",return_value={
        "image_url":"https://publisher.example/images/snow.jpg",
        "license":"https://creativecommons.org/licenses/by/4.0/",
        "credit":"Publisher photo desk","alt_text":"Snow on a neighborhood road"})
    @patch("scripts.claudia_draft_writer.approved_media_rows",return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed",return_value=True)
    @patch("scripts.claudia_draft_writer.validate_image_url",side_effect=lambda value:value)
    @patch("scripts.claudia_draft_writer.api")
    def test_public_render_failure_omits_image_and_keeps_story_published(self,mocked_api,mocked_validate,mocked_robots,mocked_media,mocked_image,mocked_render):
        from scripts.claudia_draft_writer import process_lead
        def side(base,key,path,method="GET",body=None,prefer=None):
            return (200,"[]") if method=="GET" else (201,"[]")
        mocked_api.side_effect=side
        lead={"id":"render-failure-1","title":"Snow covers local roads","summary":"Snow fell overnight.","url":"https://publisher.example/snow","source_name":"Publisher"}
        result=process_lead("https://db.example","service-key","","",lead,{"section":"news","topic":"weather"})
        self.assertTrue(result)
        omit=next(call for call in mocked_api.call_args_list if len(call.args)>3 and call.args[2].startswith("rest/v1/news_posts?slug=") and call.args[3]=="PATCH")
        patch_body=json.loads(omit.args[4].decode())
        self.assertIsNone(patch_body["image_url"])
        self.assertNotIn("status",patch_body)
        self.assertTrue(any(call.args[2].startswith("rest/v1/claudia_story_leads") and json.loads(call.args[4].decode()).get("status")=="researching" for call in mocked_api.call_args_list if len(call.args)>4))

    def test_writer_keeps_all_ingested_leads_even_without_evidence_rows(self):
        leads=[{"id":"1","title":"Has source"},{"id":"2","title":"No source"}]
        selected=leads_with_evidence("db","key",leads)
        self.assertEqual([row["id"] for row in selected],["1","2"])
    def test_weather_traffic_and_utility_alerts_outprioritize_routine_community(self):
        routine=classify_content({"title":"McMinn County community group hosts holiday celebration","summary":""})
        flood=classify_content({"title":"Flood repairs continue in Copper Basin as more rain approaches","summary":""})
        road=classify_content({"title":"I-75 northbound lane closure in Bradley County","summary":""})
        outage=classify_content({"title":"Power outage reported across Bradley County","summary":""})
        self.assertGreater(flood["priority_score"],routine["priority_score"])
        self.assertGreater(road["priority_score"],routine["priority_score"])
        self.assertGreater(outage["priority_score"],routine["priority_score"])

    def test_community_human_interest_routes_to_news_community(self):
        from scripts.claudia_draft_writer import classify_content
        examples=[
            {"title":"Johnson City barber says goal is helping neurodivergent community","summary":""},
            {"title":"Cleveland Mayor Emeritus Tom Rowland celebrates 95th birthday","summary":""},
            {"title":"East Tennessee woman makes sure nursing home residents aren't forgotten during holidays","summary":""},
        ]
        for lead in examples:
            result=classify_content(lead)
            self.assertEqual(result["section"],"news",lead["title"])
            self.assertEqual(result["topic"],"community",lead["title"])

    def test_specific_sections_route_correctly(self):
        from scripts.claudia_draft_writer import classify_content
        examples=[
            ({"title":"High school football team wins championship","summary":""},"sports","sports"),
            ({"title":"County commission approves new budget at public meeting","summary":""},"government","government"),
            ({"title":"School district announces graduation schedule","summary":""},"schools","education"),
            ({"title":"Wildlife conservation project restores river habitat","summary":""},"outdoors","outdoors"),
            ({"title":"Local restaurant opens new location","summary":""},"news","business"),
        ]
        for lead,section,topic in examples:
            result=classify_content(lead)
            self.assertEqual(result["section"],section,lead["title"])
            self.assertEqual(result["topic"],topic,lead["title"])

    def test_source_links_deduplicated(self):
        links=source_list([{"url":"https://a.com","source_name":"A"},{"url":"https://a.com","source_name":"A"}])
        self.assertEqual(links.count("https://a.com"),1)

    @patch("scripts.claudia_draft_writer.openai_json")
    def test_sensitive_subject_is_not_a_topic_based_block(self, mocked):
        from scripts.claudia_draft_writer import verify_article
        mocked.return_value={"pass":True,"confidence":0.80,"unsupported_claims":[],"conflicting_claims":[],"sensitive":True,"reason":"Evidence supports facts"}
        draft={"title":"Report","summary":"Summary","body_markdown":"Article"}
        evidence=[{"url":"https://source.example/article","source_name":"Source","excerpt":"evidence"}]
        result=verify_article("model","key",{"title":"Local report"},evidence,draft,min_confidence=0.75)
        self.assertTrue(result["passed"])

    @patch("scripts.claudia_draft_writer.openai_json")
    def test_first_two_publications_use_75_percent_threshold(self, mocked):
        from scripts.claudia_draft_writer import verify_article
        mocked.return_value={"pass":True,"confidence":0.78,"unsupported_claims":[],"conflicting_claims":[],"sensitive":False,"reason":"Supported"}
        draft={"title":"Report","summary":"Summary","body_markdown":"Article"}
        evidence=[{"url":"https://source.example/article","source_name":"Source","excerpt":"evidence"}]
        self.assertTrue(verify_article("model","key",{"title":"Local report"},evidence,draft,min_confidence=0.75)["passed"])
        self.assertFalse(verify_article("model","key",{"title":"Local report"},evidence,draft,min_confidence=0.90)["passed"])

    @patch("scripts.claudia_draft_writer.api")
    def test_verification_attempt_counter(self, mocked_api):
        from scripts.claudia_draft_writer import verification_attempts
        mocked_api.return_value=(200,json.dumps([{"id":1},{"id":2}]))
        self.assertEqual(verification_attempts("db","key"),2)


    def test_intake_leads_are_explicitly_marked(self):
        from scripts.claudia_draft_writer import is_intake_lead
        self.assertTrue(is_intake_lead({"notes":"CLAUDIA_INTAKE:abc"}))
        self.assertFalse(is_intake_lead({"notes":"ordinary discovery lead"}))

    @patch("scripts.claudia_draft_writer.verify_public_article_image",return_value=(True,"rendered"))
    @patch("scripts.claudia_draft_writer.fetch_feature_image_details", return_value={
        "image_url":"https://cdn.publisher.example/photos/story.jpg",
        "license":"https://creativecommons.org/licenses/by/4.0/",
        "credit":"A. Photographer","alt_text":"Volunteers outside the new center"})
    @patch("scripts.claudia_draft_writer.approved_media_rows", return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed", return_value=True)
    @patch("scripts.claudia_draft_writer.validate_image_url", side_effect=lambda value:value)
    @patch("scripts.claudia_draft_writer.api")
    def test_single_source_unverified_intake_publishes_with_licensed_original(self, mocked_api, mocked_validate, mocked_robots, mocked_media, mocked_image, mocked_render):
        from scripts.claudia_draft_writer import process_lead
        mocked_api.side_effect=[
            (200,"[]"), (200,json.dumps([{"evidence_type":"source","url":"https://publisher.example/story","source_name":"Publisher","excerpt":"One sourced report."}])),
            (200,"[]"), (201,"[]"), (204,"")
        ]
        lead={"id":"intake-1","title":"Submitted local report","summary":"Details from a submitted file.","url":"https://publisher.example/story","source_name":"Publisher","notes":"CLAUDIA_INTAKE:source-1"}
        result=process_lead("https://db.example","service-key","","",lead,{"section":"news","topic":"community"})
        self.assertTrue(result)
        published=[call for call in mocked_api.call_args_list if call.args[2]=="rest/v1/news_posts" and call.args[3]=="POST"]
        self.assertEqual(len(published),1)
        row=json.loads(published[0].args[4].decode())
        self.assertEqual(row["status"],"published")
        self.assertIn("Developing/source-attributed",row["body"])
        self.assertIn("https://publisher.example/story",row["body"])
        self.assertIn("A. Photographer",row["body"])
        self.assertIn("creativecommons.org/licenses/by/4.0",row["body"])
        self.assertIn("CLAUDIA_IMAGE_ALT: Volunteers outside the new center",row["body"])
        self.assertEqual(row["image_url"],"https://cdn.publisher.example/photos/story.jpg")
        self.assertFalse(any(call.args[2]=="rest/v1/claudia_story_drafts" for call in mocked_api.call_args_list))

    @patch("scripts.claudia_draft_writer.fetch_feature_image_details",side_effect=LookupError("publisher page has no image metadata"))
    @patch("scripts.claudia_draft_writer.approved_media_rows",return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed",return_value=True)
    @patch("scripts.claudia_draft_writer.validate_image_url",side_effect=lambda value:value)
    @patch("scripts.claudia_draft_writer.verify_public_article_image",return_value=(True,"rendered"))
    @patch("scripts.claudia_draft_writer.api")
    @patch.dict("os.environ",{"CLAUDIA_SOURCE_IMAGE_POLICY":"licensed"})
    def test_publisher_rss_image_is_used_when_article_metadata_has_no_image(self,mocked_api,mocked_render,mocked_validate,mocked_robots,mocked_media,mocked_page):
        from scripts.claudia_draft_writer import process_lead
        mocked_api.side_effect=[(200,"[]"),(200,"[]"),(201,"[]"),(204,"")]
        lead={"id":"rss-image-1","title":"Road closure update","summary":"A road is closed.","url":"https://publisher.example/story",
              "source_name":"Publisher","notes":"CLAUDIA_SOURCE_IMAGE_URL:https://cdn.publisher.example/photos/road.jpg\nCLAUDIA_SOURCE_IMAGE_KIND:feed-preview"}
        self.assertTrue(process_lead("https://db.example","service-key","","",lead,{"section":"news","topic":"traffic"}))
        post=next(call for call in mocked_api.call_args_list if call.args[2]=="rest/v1/news_posts" and call.args[3]=="POST")
        row=json.loads(post.args[4].decode())
        self.assertNotIn("image_url",row)
        self.assertIn("Image note:",row["body"])
        mocked_validate.assert_not_called()

    def test_photos_headline_is_detected_as_a_required_photograph(self):
        from scripts.claudia_draft_writer import is_photo_required
        self.assertTrue(is_photo_required("PHOTOS: Snow falls across East Tennessee"))
        self.assertTrue(is_photo_required("Photos from the community parade"))
        self.assertFalse(is_photo_required("Photographer documents the storm"))

    @patch("scripts.claudia_draft_writer.urllib.request.urlopen")
    def test_public_article_verifier_requires_the_rendered_story_image(self,mocked_open):
        from scripts.claudia_draft_writer import verify_public_article_image
        response=unittest.mock.MagicMock()
        response.status=200
        response.read.return_value=b'<article id="story"><img class="story-image" src="https://cdn.example/photo.jpg?x=1&amp;y=2"></article>'
        mocked_open.return_value.__enter__.return_value=response
        ok,reason=verify_public_article_image("claudia-auto-test","https://cdn.example/photo.jpg?x=1&y=2",attempts=1)
        self.assertTrue(ok,reason)
        response.read.return_value=b'<html><body><main>Loading story...</main><script src="story-page.js"></script></body></html>'
        ok,reason=verify_public_article_image("claudia-auto-test","https://cdn.example/photo.jpg?x=1&y=2",attempts=1)
        self.assertTrue(ok)
        self.assertIn("loading shell",reason)
        response.read.return_value=b'<article id="story"><p>No image here</p></article>'
        ok,reason=verify_public_article_image("claudia-auto-test","https://cdn.example/photo.jpg?x=1&y=2",attempts=1)
        self.assertFalse(ok)
        self.assertIn("did not render",reason)

    def test_google_news_rss_feed_is_detected_as_non_publisher_image_source(self):
        from scripts.claudia_draft_writer import is_google_news_rss_url
        self.assertTrue(is_google_news_rss_url("https://news.google.com/rss/search?q=Chattanooga"))
        self.assertTrue(is_google_news_rss_url("https://news.google.com/rss/articles/encoded-token"))
        self.assertFalse(is_google_news_rss_url("https://www.local3news.com/rss/local.xml"))
        self.assertFalse(is_google_news_rss_url("https://www.local3news.com/story"))

    def test_image_validator_rejects_google_news_article_tokens(self):
        from scripts.claudia_draft_writer import validate_image_url
        self.assertIsNone(validate_image_url("https://news.google.com/rss/articles/encoded-story-token?oc=5"))

    def test_image_signature_accepts_raster_and_rejects_html(self):
        from scripts.claudia_draft_writer import _image_signature
        self.assertTrue(_image_signature(bytes.fromhex("ffd8ff") + b"jpeg"))
        self.assertTrue(_image_signature(bytes.fromhex("89504e470d0a1a0a") + b"png"))
        self.assertFalse(_image_signature(b"<!doctype html><html>"))
        self.assertFalse(_image_signature(b"<svg xmlns='http://www.w3.org/2000/svg'>"))

    def test_staged_image_is_not_usable_without_rights_approval(self):
        from scripts.claudia_draft_writer import media_source_url
        source="https://publisher.example/photos/story.jpg"
        media={"status":"staged","rights_basis":"FLAGGED — attribution recorded","source_url":source}
        self.assertIsNone(media_source_url("https://db.example",media))

    def test_approved_image_requires_rights_basis_and_original_source_url(self):
        from scripts.claudia_draft_writer import media_source_url
        source="https://publisher.example/photos/story.jpg"
        media={"status":"approved","rights_basis":"Creative Commons BY 4.0","source_url":source}
        self.assertEqual(media_source_url("https://db.example",media),source)
        media["rights_basis"]=""
        self.assertIsNone(media_source_url("https://db.example",media))

    def test_only_explicit_reusable_licenses_are_accepted(self):
        from scripts.claudia_draft_writer import reusable_image_license
        self.assertTrue(reusable_image_license("https://creativecommons.org/licenses/by/4.0/"))
        self.assertTrue(reusable_image_license("Public Domain"))
        self.assertFalse(reusable_image_license("https://creativecommons.org/licenses/by-nc/4.0/"))
        self.assertFalse(reusable_image_license(""))

    def test_image_without_source_url_does_not_block_or_create_a_public_copy(self):
        from scripts.claudia_draft_writer import media_source_url
        media={"status":"staged","rights_basis":"FLAGGED","source_url":None}
        self.assertIsNone(media_source_url("https://db.example",media))

    def test_media_without_original_source_is_not_republished(self):
        from scripts.claudia_draft_writer import media_source_url
        media={"id":"media-1","status":"attached","source_url":None}
        self.assertIsNone(media_source_url("https://db.example",media))


    @patch("scripts.claudia_draft_writer.acquire_and_copy",return_value={"url":"https://db.example/storage/v1/object/public/claudia-source-images/orig-2/a.jpg","method":"downloaded"})
    @patch("scripts.claudia_draft_writer.verify_public_article_image", return_value=(True,"rendered"))
    @patch("scripts.claudia_draft_writer.fetch_feature_image_details", return_value={"image_url":"https://publisher.example/images/story.jpg"})
    @patch("scripts.claudia_draft_writer.approved_media_rows", return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed", return_value=True)
    @patch("scripts.claudia_draft_writer.validate_image_url", side_effect=lambda value:value)
    @patch("scripts.claudia_draft_writer.api")
    @patch.dict("os.environ",{"CLAUDIA_SOURCE_IMAGE_POLICY":"licensed"})
    def test_unlicensed_original_without_specific_owned_artwork_is_omitted(self, mocked_api, mocked_validate, mocked_robots, mocked_media, mocked_page, mocked_render, mocked_copy):
        from scripts.claudia_draft_writer import process_lead
        mocked_api.side_effect=[(200,"[]"),(200,"[]"),(200,"[]"),(200,"[]"),(201,"[]"),(204,"")]
        lead={"id":"orig-2","title":"Community volunteers open new center","summary":"A local center opened.","url":"https://publisher.example/story","source_name":"Publisher"}
        self.assertTrue(process_lead("https://db.example","service-key","","",lead,{"section":"news","topic":"community"}))
        post=next(call for call in mocked_api.call_args_list if call.args[2]=="rest/v1/news_posts" and call.args[3]=="POST")
        row=json.loads(post.args[4].decode())
        self.assertNotIn("image_url",row)
        self.assertIn("Image note:",row["body"])
        self.assertNotIn("Original image source",row["body"])

    @patch("scripts.claudia_draft_writer.acquire_and_copy",return_value=None)
    @patch("scripts.claudia_draft_writer.verify_public_article_image", return_value=(True,"rendered"))
    @patch("scripts.claudia_draft_writer.fetch_feature_image_details", return_value={"image_url":"https://publisher.example/images/story.jpg"})
    @patch("scripts.claudia_draft_writer.approved_media_rows", return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed", return_value=True)
    @patch("scripts.claudia_draft_writer.validate_image_url", side_effect=lambda value:value)
    @patch("scripts.claudia_draft_writer.api")
    @patch.dict("os.environ",{"CLAUDIA_SOURCE_IMAGE_POLICY":"licensed"})
    def test_unlicensed_publisher_image_without_specific_match_is_omitted(self, mocked_api, mocked_validate, mocked_robots, mocked_media, mocked_page, mocked_render, mocked_copy):
        from scripts.claudia_draft_writer import process_lead
        mocked_api.side_effect=[(200,"[]"),(200,"[]"),(200,"[]"),(200,"[]"),(201,"[]"),(204,"")]
        lead={"id":"orig-1","title":"Community volunteers open new center","summary":"A local center opened.","url":"https://publisher.example/story","source_name":"Publisher"}
        self.assertTrue(process_lead("https://db.example","service-key","","",lead,{"section":"news","topic":"community"}))
        post=next(call for call in mocked_api.call_args_list if call.args[2]=="rest/v1/news_posts" and call.args[3]=="POST")
        row=json.loads(post.args[4].decode())
        self.assertNotIn("image_url",row)
        self.assertIn("Image note:",row["body"])
        self.assertNotIn("rights remain with the publisher",row["body"])

    @patch.dict("os.environ",{"CLAUDIA_SOURCE_IMAGE_POLICY":"licensed"})
    @patch("scripts.claudia_draft_writer.verify_public_article_image", return_value=(True,"rendered"))
    @patch("scripts.claudia_draft_writer.fetch_feature_image_details", return_value={"image_url":"https://publisher.example/images/story.jpg"})
    @patch("scripts.claudia_draft_writer.approved_media_rows", return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed", return_value=True)
    @patch("scripts.claudia_draft_writer.validate_image_url", side_effect=lambda value:value)
    @patch("scripts.claudia_draft_writer.api")
    def test_unlicensed_original_without_specific_match_is_omitted(self, mocked_api, mocked_validate, mocked_robots, mocked_media, mocked_page, mocked_render):
        from scripts.claudia_draft_writer import process_lead
        mocked_api.side_effect=[(200,"[]"),(200,"[]"),(200,"[]"),(200,"[]"),(201,"[]"),(204,"")]
        lead={"id":"image-fallback-1","title":"Community volunteers open new center","summary":"A local center opened.","url":"https://publisher.example/story","source_name":"Publisher"}
        result=process_lead("https://db.example","service-key","","",lead,{"section":"news","topic":"community"})
        self.assertTrue(result)
        self.assertEqual(mocked_page.call_count,1)
        post=next(call for call in mocked_api.call_args_list if call.args[2]=="rest/v1/news_posts" and call.args[3]=="POST")
        row=json.loads(post.args[4].decode())
        self.assertNotIn("image_url",row)
        self.assertIn("Image note:",row["body"])
        self.assertNotIn("publisher.example/images",row.get("image_url",""))

    @patch("scripts.claudia_draft_writer.verify_public_article_image", return_value=(True,"rendered"))
    @patch("scripts.claudia_draft_writer.fetch_feature_image_details", return_value={
        "image_url":"https://publisher.example/images/story.jpg",
        "license":"https://creativecommons.org/licenses/by/4.0/",
        "credit":"Publisher photo desk","alt_text":"Community volunteers at the new center"})
    @patch("scripts.claudia_draft_writer.approved_media_rows", return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed", return_value=True)
    @patch("scripts.claudia_draft_writer.validate_image_url", side_effect=lambda value:value)
    @patch("scripts.claudia_draft_writer.api")
    def test_publisher_feature_image_publishes_with_provenance(self, mocked_api, mocked_validate, mocked_robots, mocked_media, mocked_page, mocked_render):
        from scripts.claudia_draft_writer import process_lead
        mocked_api.side_effect=[(200,"[]"),(200,"[]"),(201,"[]"),(204,"")]
        lead={"id":"image-source-1","title":"Community volunteers open new center","summary":"A local center opened.","url":"https://publisher.example/story","source_name":"Publisher"}
        self.assertTrue(process_lead("https://db.example","service-key","","",lead,{"section":"news","topic":"community"}))
        mocked_page.assert_called_once_with("https://publisher.example/story")
        published=[call for call in mocked_api.call_args_list if call.args[2]=="rest/v1/news_posts" and call.args[3]=="POST"]
        row=json.loads(published[0].args[4].decode())
        self.assertEqual(row["image_url"],"https://publisher.example/images/story.jpg")
        mocked_render.assert_called_once_with("claudia-auto-image-source-1","https://publisher.example/images/story.jpg")
        self.assertIn("Original image source",row["body"])
        self.assertIn("Publisher photo desk",row["body"])


    @patch("scripts.claudia_draft_writer.fetch_article",return_value={
        "url":"https://publisher.example/local/story","title":"Publisher headline",
        "text":"Verified publisher article paragraph with useful local reporting and factual context. "*18,
        "image_url":"https://publisher.example/images/original.jpg","thin":False})
    @patch("scripts.claudia_draft_writer.resolve_source_page",return_value="https://publisher.example/local/story")
    def test_google_news_lead_is_enriched_from_the_actual_publisher_page(self,mock_resolve,mock_fetch):
        from scripts.claudia_draft_writer import enrich_google_news_lead
        lead={"id":"google-lead-1","title":"Local story","summary":"Short feed summary",
              "url":"https://news.google.com/rss/articles/CBMiExample?oc=5","source_name":"Google News feed"}
        evidence=[{"evidence_type":"source","url":lead["url"],"source_name":"Google News feed","excerpt":"Short feed"}]
        updated,rows,article=enrich_google_news_lead(lead,evidence)
        self.assertEqual(updated["url"],"https://publisher.example/local/story")
        self.assertEqual(updated["source_name"],"publisher.example")
        self.assertEqual(rows[0]["url"],"https://publisher.example/local/story")
        self.assertGreater(len(rows[0]["excerpt"]),500)
        self.assertFalse(any("news.google.com" in item["url"] for item in rows))
        self.assertEqual(article["image_url"],"https://publisher.example/images/original.jpg")
        mock_resolve.assert_called_once()
        mock_fetch.assert_called_once_with("https://publisher.example/local/story")

    @patch("scripts.claudia_draft_writer.resolve_source_page",return_value="")
    def test_unresolved_google_news_link_keeps_original_evidence(self,mock_resolve):
        from scripts.claudia_draft_writer import enrich_google_news_lead
        lead={"id":"google-lead-2","title":"Local story","url":"https://news.google.com/rss/articles/CBMiExample?oc=5"}
        evidence=[{"evidence_type":"source","url":lead["url"],"excerpt":"Original feed summary"}]
        updated,rows,article=enrich_google_news_lead(lead,evidence)
        self.assertEqual(updated["url"],lead["url"])
        self.assertEqual(rows,evidence)
        self.assertIsNone(article)

if __name__=="__main__":
    unittest.main()
