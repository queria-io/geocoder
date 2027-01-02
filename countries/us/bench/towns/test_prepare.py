"""Use synthetic geometry only."""

import unittest
import shapely as sh
from prepare import classify


class TownBoundaryTest(unittest.TestCase):
    def test_unique_containment(self):
        areas = [("1", "A", sh.box(0, 0, 2, 2)), ("2", "B", sh.box(1, 0, 3, 2))]
        tree = sh.STRtree([a[2] for a in areas])
        matches = classify(
            tree,
            areas,
            [
                sh.Point(0.5, 1),
                sh.Point(1.5, 1),
                sh.Point(3, 1),
                sh.LineString([(0.5, 1), (2.5, 1)]),
                sh.LineString([(2.1, 1), (2.9, 1)]),
            ],
        )
        self.assertEqual(matches[0], areas[0])
        self.assertIsNone(matches[1])
        self.assertNotIn(2, matches)
        self.assertNotIn(3, matches)
        self.assertEqual(matches[4], areas[1])


if __name__ == "__main__":
    unittest.main()
