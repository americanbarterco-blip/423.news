import unittest
from scripts.claudia_apex_quality import evaluate_publication_gate, publisher_domain


class ClaudiaApexQualityTests(unittest.TestCase):
    def test_domain_normalization(self):
        self.assertEqual(publisher_domain("https://www.example.com/story"), "example.com")
        self.assertEqual(publisher_domain("https://news.example.org/item"), "news.example.org")
        self.assertEqual(publisher_domain("not a url"), "")

    def test_low_impact_can_proceed_as_attributed_developing_coverage(self):
        result=evaluate_publication_gate(False,[{"url":"https://one.example/story"}],None)
        self.assertTrue(result["passed"])
        self.assertEqual(result["gate"],"standard_attributed")

    def test_high_impact_requires_two_distinct_publisher_domains(self):
        evidence=[{"url":"https://www.publisher.example/a"},{"url":"https://publisher.example/b"}]
        result=evaluate_publication_gate(True,evidence,{"passed":True})
        self.assertFalse(result["passed"])
        self.assertIn("two distinct publisher domains",result["reason"])

    def test_high_impact_requires_a_passing_factual_check(self):
        evidence=[{"url":"https://one.example/a"},{"url":"https://two.example/b"}]
        for verification in (None,{"passed":False},{"passed":"true"}):
            with self.subTest(verification=verification):
                self.assertFalse(evaluate_publication_gate(True,evidence,verification)["passed"])

    def test_high_impact_passes_only_after_both_gates(self):
        evidence=[{"url":"https://one.example/a"},{"url":"https://two.example/b"}]
        result=evaluate_publication_gate(True,evidence,{"passed":True})
        self.assertTrue(result["passed"])
        self.assertEqual(result["gate"],"high_impact_verified")
        self.assertEqual(len(result["domains"]),2)


if __name__=="__main__":
    unittest.main()
