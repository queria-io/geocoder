import unittest

from linked import audit


class TestLinks(unittest.TestCase):
    def test_link_is_distinct_from_exact(self):
        samples = [{"input": "synthetic", "suite": "spelling", "id": "P"}] * 5
        rows = [{"address": "synthetic", "results": [
            {"evidence": {"address_detail_pid": pid, "alias": alias}}
        ] if pid else []} for pid, alias in [
            ("P", False), ("Q", False), ("A", True), ("B", True), (None, False)]]
        self.assertEqual(audit(samples, rows, {"A": "P", "B": "Q"}),
                         dict(exact=1, other_principal=1, linked=1, other_alias=1, unanswered=1))
        estimate = {"address": "synthetic", "results": [
            {"method": "interpolation", "evidence": {"anchor_pids": ["X", "Y"]}}]}
        self.assertEqual(audit(samples[:1], [estimate], {}), {"interpolation": 1})
        site = {"address": "synthetic", "results": [
            {"match_level": "parent_site", "evidence": {"address_detail_pid": "P", "alias": False}}]}
        self.assertEqual(audit(samples[:1], [site], {}), {"parent_site": 1})
        with self.assertRaises(ValueError):
            audit(samples, rows, {})
        with self.assertRaises(ValueError):
            audit(samples, rows[:-1], {"A": "P", "B": "Q"})
        with self.assertRaises(ValueError):
            audit([{**samples[0], "input": "different"}], rows[:1], {})


if __name__ == "__main__":
    unittest.main()
