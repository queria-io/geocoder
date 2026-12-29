"""Run with PYTHONPATH=scripts python bench/hpms_test.py."""
import unittest
from shapely import LineString, MultiLineString
from hpms import marks


class SectionTests(unittest.TestCase):
    def test_tenths(self):
        line = LineString([(0, 0), (1, 0)])
        points = list(marks("PR-3", 0, 1, line))
        self.assertEqual([k for k, p in points], list(range(17)))
        self.assertAlmostEqual(points[10][1].x, 1 / 1.609344)
        self.assertEqual(list(marks("PR-3 NB", 0, 1, line)), [])
        self.assertEqual(list(marks("PR-3", 1, 0, line)), [])

    def test_no_gap_bridging(self):
        line = MultiLineString([[(0, 0), (1, 0)], [(2, 0), (3, 0)]])
        self.assertEqual(list(marks("PR-3", 0, 1, line)), [])


if __name__ == "__main__":
    unittest.main()
