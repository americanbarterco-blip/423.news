import json
import unittest
from unittest.mock import patch
from scripts.claudia_draft_writer import domain, distinct_domains, eligible_evidence, parse_model_json, source_list, leads_with_evidence, region_profile, classify_content, is_duplicate_title, requires_strong_verification

class ClaudiaAutoPublisherTests(unittest.TestCase):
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

    def test_claudia_editorial_length_guidance_is_format_based_not_a_quota(self):
        from scripts.claudia_draft_writer import build_prompt
        prompt=build_prompt({"title":"Road closure update","summary":"Officials announced a closure."},
            [{"source_name":"County","url":"https://county.example","excerpt":"The road closes Monday."}],
            {"section":"news","topic":"traffic"})
        self.assertIn("short verified alert or developing update may be 80-180 words",prompt)
        self.assertIn("standard standalone report should normally aim for 350-650 words",prompt)
        self.assertIn("These are editorial guides, not minimums or quotas",prompt)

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
        self.assertIn("queue uncertain media for human review",prompt)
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
    @patch("scripts.claudia_draft_writer.api")
    def test_missing_original_image_is_held_in_private_review_without_publication(self,mocked_api, mocked_media, mocked_robots, mocked_image):
        from scripts.claudia_draft_writer import process_lead
        mocked_api.side_effect=[(200,"[]"),(200,"[]"),(200,"[]"),(200,"[]"),(201,"[]"),(204,"")]
        lead={"id":"lead-2","title":"Unverified item","summary":"A source says a new project was announced.","url":"https://source.example/item","source_name":"Example News"}
        result=process_lead("https://db.example","service-key"," ","",lead,{"section":"news","topic":"general"})
        self.assertFalse(result)
        self.assertEqual(mocked_image.call_count,3)
        self.assertFalse(any(call.args[2]=="rest/v1/news_posts" for call in mocked_api.call_args_list))
        review=json.loads(next(call for call in mocked_api.call_args_list if call.args[2]=="rest/v1/claudia_story_drafts" and call.args[3]=="POST").args[4].decode())
        self.assertEqual(review["status"],"needs_review")
        self.assertIn("original-image",review["editor_notes"].lower())
        lead_update=json.loads(mocked_api.call_args_list[-1].args[4].decode())
        self.assertEqual(lead_update["status"],"reviewed")
        self.assertIn("CLAUDIA_IMAGE_REVIEW",lead_update["notes"])

    @patch("scripts.claudia_draft_writer.fetch_feature_image_details", side_effect=LookupError("publisher image missing"))
    @patch("scripts.claudia_draft_writer.approved_media_rows", return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed", return_value=True)
    @patch("scripts.claudia_draft_writer.api")
    def test_legacy_published_photos_post_without_image_is_withdrawn_and_held(self,mocked_api,mocked_robots,mocked_media,mocked_image):
        from scripts.claudia_draft_writer import process_lead
        calls=[]
        def api_side_effect(base,key,path,method="GET",body=None,prefer=None):
            calls.append((path,method,body))
            if path.startswith("rest/v1/news_posts?slug="):
                return 200,json.dumps([{"id":"post-legacy-1","slug":"claudia-auto-legacy-1",
                    "title":"PHOTOS: Snow falls across East Tennessee","status":"published","image_url":None}])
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
        self.assertFalse(result)
        withdraw=next(item for item in calls if item[0]=="rest/v1/news_posts?id=eq.post-legacy-1" and item[1]=="PATCH")
        self.assertEqual(json.loads(withdraw[2].decode())["status"],"draft")
        self.assertFalse(any(path=="rest/v1/news_posts" and method=="POST" for path,method,_ in calls))
        review=next(item for item in calls if item[0]=="rest/v1/claudia_story_drafts" and item[1]=="POST")
        self.assertEqual(json.loads(review[2].decode())["status"],"needs_review")

    @patch("scripts.claudia_draft_writer.fetch_feature_image_details", side_effect=LookupError("publisher image missing"))
    @patch("scripts.claudia_draft_writer.approved_media_rows", return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed", return_value=True)
    @patch("scripts.claudia_draft_writer.api")
    def test_photos_headline_is_never_published_without_a_photograph(self,mocked_api,mocked_robots,mocked_media,mocked_image):
        from scripts.claudia_draft_writer import process_lead
        mocked_api.side_effect=[(200,"[]"),(200,"[]"),(200,"[]"),(200,"[]"),(201,"[]"),(204,"")]
        lead={"id":"photos-story-1","title":"PHOTOS: Snow falls across East Tennessee","summary":"Snow fell across the region.","url":"https://publisher.example/snow","source_name":"Publisher"}
        result=process_lead("https://db.example","service-key","","",lead,{"section":"news","topic":"weather"})
        self.assertFalse(result)
        self.assertFalse(any(call.args[2]=="rest/v1/news_posts" for call in mocked_api.call_args_list))
        review=json.loads(next(call for call in mocked_api.call_args_list if call.args[2]=="rest/v1/claudia_story_drafts" and call.args[3]=="POST").args[4].decode())
        self.assertEqual(review["status"],"needs_review")
        self.assertIn("PHOTOS headline requires",review["editor_notes"])

    @patch("scripts.claudia_draft_writer.verify_public_article_image",return_value=(False,"no story-image element"))
    @patch("scripts.claudia_draft_writer.fetch_feature_image_details",return_value={
        "image_url":"https://publisher.example/images/snow.jpg",
        "license":"https://creativecommons.org/licenses/by/4.0/",
        "credit":"Publisher photo desk","alt_text":"Snow on a neighborhood road"})
    @patch("scripts.claudia_draft_writer.approved_media_rows",return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed",return_value=True)
    @patch("scripts.claudia_draft_writer.validate_image_url",side_effect=lambda value:value)
    @patch("scripts.claudia_draft_writer.api")
    def test_public_render_failure_reverts_published_row_to_draft(self,mocked_api,mocked_validate,mocked_robots,mocked_media,mocked_image,mocked_render):
        from scripts.claudia_draft_writer import process_lead
        mocked_api.side_effect=[(200,"[]"),(200,"[]"),(201,"[]"),(204,""),(200,"[]"),(201,"[]"),(204,"")]
        lead={"id":"render-failure-1","title":"Snow covers local roads","summary":"Snow fell overnight.","url":"https://publisher.example/snow","source_name":"Publisher"}
        result=process_lead("https://db.example","service-key","","",lead,{"section":"news","topic":"weather"})
        self.assertFalse(result)
        rollback=next(call for call in mocked_api.call_args_list if len(call.args)>3 and call.args[2].startswith("rest/v1/news_posts?slug=") and call.args[3]=="PATCH")
        self.assertEqual(json.loads(rollback.args[4].decode())["status"],"draft")
        review=next(call for call in mocked_api.call_args_list if len(call.args)>3 and call.args[2]=="rest/v1/claudia_story_drafts" and call.args[3]=="POST")
        self.assertEqual(json.loads(review.args[4].decode())["status"],"needs_review")
        self.assertFalse(any(call.args[2].startswith("rest/v1/claudia_story_leads") and json.loads(call.args[4].decode()).get("status")=="drafted" for call in mocked_api.call_args_list))

    def test_writer_keeps_all_ingested_leads_even_without_evidence_rows(self):
        leads=[{"id":"1","title":"Has source"},{"id":"2","title":"No source"}]
        selected=leads_with_evidence("db","key",leads)
        self.assertEqual([row["id"] for row in selected],["1","2"])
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


    @patch("scripts.claudia_draft_writer.fetch_feature_image_details", return_value={"image_url":"https://publisher.example/images/story.jpg"})
    @patch("scripts.claudia_draft_writer.approved_media_rows", return_value=[])
    @patch("scripts.claudia_draft_writer.robots_allowed", return_value=True)
    @patch("scripts.claudia_draft_writer.validate_image_url", side_effect=lambda value:value)
    @patch("scripts.claudia_draft_writer.api")
    def test_unlicensed_original_is_held_for_review_instead_of_using_stock(self, mocked_api, mocked_validate, mocked_robots, mocked_media, mocked_page):
        from scripts.claudia_draft_writer import process_lead
        mocked_api.side_effect=[(200,"[]"),(200,"[]"),(200,"[]"),(200,"[]"),(201,"[]"),(204,"")]
        lead={"id":"image-fallback-1","title":"Community volunteers open new center","summary":"A local center opened.","url":"https://publisher.example/story","source_name":"Publisher"}
        result=process_lead("https://db.example","service-key","","",lead,{"section":"news","topic":"community"})
        self.assertFalse(result)
        self.assertEqual(mocked_page.call_count,1)
        self.assertFalse(any(call.args[2]=="rest/v1/news_posts" for call in mocked_api.call_args_list))
        review=json.loads(next(call for call in mocked_api.call_args_list if call.args[2]=="rest/v1/claudia_story_drafts" and call.args[3]=="POST").args[4].decode())
        self.assertEqual(review["status"],"needs_review")
        self.assertIn("no verified public-domain or reusable license",review["editor_notes"])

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

if __name__=="__main__":
    unittest.main()
