import unittest
from ambiguity import report


class AmbiguityTests(unittest.TestCase):
    def test_truncation_is_distinct_from_missing_candidates(self):
        answers = [dict(match_level="address",codes=dict(municipality="000000"),
                        source=dict(id=str(i)),latitude=45,longitude=10) for i in range(5)]
        rows = [dict(input_id=str(i),address="Example",answers=answers,code="000000",lat=45,lon=10)
                for i in range(6)]
        stats = report(rows)[6]
        self.assertEqual(stats["within_limit"],5)
        self.assertEqual(stats["missing_below_limit"],0)
        self.assertEqual(stats["extra_candidates"],0)
        answers[0]["source"]["id"]="other"
        stats = report(rows)[6]
        self.assertEqual(stats["extra_candidates"],6)
        self.assertEqual(stats["missing_below_limit"],6)
