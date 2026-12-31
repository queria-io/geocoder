"""Parcel geometry tests without any real address rows."""

import unittest

from parcel_anchor import unique_inside
from shapely import MultiPolygon, Point, Polygon, STRtree, box


class AnchorTest(unittest.TestCase):
    def test_one_interior_location(self):
        points = STRtree([Point(0, 0), Point(1, 1), Point(4, 4)])
        self.assertEqual(unique_inside(points, box(0, 0, 2, 2)), 1)
        self.assertIsNone(unique_inside(points, box(0, 0, 1, 1)))
        self.assertIsNone(unique_inside(points, box(-1, -1, 2, 2)))

    def test_reject_ambiguous_geometry(self):
        points = STRtree([Point(1, 1)])
        self.assertIsNone(
            unique_inside(points, MultiPolygon([box(0, 0, 2, 2), box(3, 3, 4, 4)]))
        )
        self.assertIsNone(
            unique_inside(points, Polygon([(0, 0), (2, 2), (0, 2), (2, 0), (0, 0)]))
        )
        self.assertIsNone(
            unique_inside(points, box(0, 0, 3, 3).difference(box(0.5, 0.5, 1.5, 1.5)))
        )
