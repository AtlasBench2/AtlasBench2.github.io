import copy
import unittest

from validate_repo import ROOT, load_json, validate_submission_record


class ReviewGateTests(unittest.TestCase):
    def setUp(self):
        self.item, self.blind = load_json(ROOT / "data/submissions.json")["items"][:2]
        self.item.update(is_demo=False, workflow_stage="decided", certification_decision="certified")
        self.item["decision"].update(meta_reviewer_id="chair", verdict="certified", decided_at="2026-12-12")
        for number, review in enumerate(self.item["human_reviews"]):
            review.update(reviewer_id=f"expert-{number}", coi_clear=True)

    def errors(self, item):
        return validate_submission_record(item, {item["node_id"]}, "fixture")

    def test_valid(self):
        self.assertEqual(self.errors(self.item), [])
        self.assertEqual(self.errors(self.blind), [])

    def test_blind_stage(self):
        for key in ("human_reviews", "decision"):
            record = copy.deepcopy(self.blind)
            record["is_demo"] = False
            record[key] = self.item[key]
            self.assertTrue(self.errors(record))
        self.blind["ai_audit"]["ai_scores"] = {"S": 4}
        self.assertTrue(self.errors(self.blind))

    def test_independent_reviews(self):
        for key, value in (("reviewer_id", " EXPERT-0 "), ("frozen", False),
                           ("coi_clear", False), ("revision_id", "old"),
                           ("reviewer", self.item["human_reviews"][0]["reviewer"])):
            with self.subTest(key=key):
                record = copy.deepcopy(self.item)
                record["human_reviews"][1][key] = value
                self.assertTrue(self.errors(record))
        self.item["human_reviews"].pop()
        self.assertTrue(self.errors(self.item))

    def test_contradictory_decisions(self):
        for key, value in (("verdict", "revision"), ("meta_reviewer_id", "expert-1"),
                           ("decided_at", None), ("unresolved_blocking_ids", ["A"])):
            with self.subTest(key=key):
                record = copy.deepcopy(self.item)
                record["decision"][key] = value
                self.assertTrue(self.errors(record))
        self.item["eval_report"]["invalid_run"] = True
        self.assertTrue(self.errors(self.item))
        self.item["eval_report"]["invalid_run"] = False
        self.item["workflow_stage"] = "in_review"
        self.assertTrue(self.errors(self.item))


if __name__ == "__main__":
    unittest.main()
