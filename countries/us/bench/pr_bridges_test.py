"""Synthetic road measures only."""

import unittest

from pr_bridges import corrected, label


class BridgeTest(unittest.TestCase):
    def setUp(self):
        self.points = {
            k: {"lat": k, "lng": -k, "county": "A", "section": f"s{k}", "tenth": k}
            for k in range(3, 8)
        }

    def project(self, a, b, target=5):
        anchors = {3: [(a, "a")], 7: [(b, "b")]}
        return corrected(self.points, anchors, sorted(anchors), target)

    def test_bounded_step_and_lineage(self):
        self.assertEqual(
            self.project(6, 10),
            dict(self.points[5], lat=7, lng=-7, section="s5|s7|NBI2025:a:b"),
        )
        self.assertEqual(self.project(2, 4)["lat"], 4)
        self.assertEqual(self.points[5]["lat"], 5)

    def test_only_shared_steps_within_the_same_county(self):
        self.assertEqual(self.project(1, 5)["lat"], 3)
        self.assertEqual(self.project(4, 10)["lat"], 6)
        self.assertEqual(self.project(4.9, 10)["lat"], 6)
        self.points[7]["county"] = "B"
        self.assertEqual(self.project(5, 9)["lat"], 6)
        del self.points[7]
        self.assertEqual(self.project(5, 9)["lat"], 6)

    def test_no_consensus(self):
        for pair in [(3, 9), (2, 9), (10, 9), (4, 7)]:
            self.assertIsNone(self.project(*pair))
        for t in [2, 3, 7, 8]:
            self.assertIsNone(self.project(5, 9, t))
        self.assertIsNone(
            corrected(self.points, {3: [(4, "a"), (5, "c")], 7: [(9, "b")]}, [3, 7], 5)
        )
        self.assertIsNone(
            corrected(self.points, {3: [(4, "a")], 7: [(9, "a")]}, [3, 7], 5)
        )

    def test_boundary_or_missing_neighbor(self):
        self.points[6]["county"] = "B"
        self.assertIsNone(self.project(5, 9))
        del self.points[6]
        self.assertIsNone(self.project(5, 9))

    def test_label_requires_matching_route_on_bridge(self):
        row = {
            "FACILITY_CARRIED_007": "PR-001 2.75 KM",
            "ROUTE_NUMBER_005D": "00001",
            "RECORD_TYPE_005A": "1",
        }
        self.assertEqual(label(row), ("PR-1", 27.5))
        self.assertIsNone(label(dict(row, ROUTE_NUMBER_005D="00002")))
        self.assertIsNone(label(dict(row, RECORD_TYPE_005A="2")))
