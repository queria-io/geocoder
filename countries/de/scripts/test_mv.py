"""Synthetic boundary controls without any address fixtures."""

import unittest

import shapely
from mv import assign


class Districts(unittest.TestCase):
    def test_boundary_overlap_and_hole_are_not_assigned(self):
        a = shapely.Polygon(
            [(0, 0), (6, 0), (6, 6), (0, 6)], holes=[[(1, 1), (2, 1), (2, 2), (1, 2)]]
        )
        b = shapely.box(5, 0, 10, 6)
        tree = shapely.STRtree(
            shapely.points([(3, 3), (7, 3), (0, 3), (5.5, 2), (1.5, 1.5), (-1, 2)])
        )
        self.assertEqual(list(assign(tree, [a, b])), [0, 1, -1, -1, -1, -1])
