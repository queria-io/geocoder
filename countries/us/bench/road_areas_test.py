"""Run with python -m unittest bench/road_areas_test.py from countries/us."""

import unittest

import shapely as sh

from scripts.road_areas import classify


class EnvelopeTest(unittest.TestCase):
    def test_interior_exterior_border_hole_and_overlap(self):
        shapes = sh.from_wkt(
            [
                "POLYGON ((0 0,10 0,10 10,0 10,0 0),(2 2,2 4,4 4,4 2,2 2))",
                "POLYGON ((8 8,12 8,12 12,8 12,8 8))",
            ]
        )
        boxes = [
            sh.box(5, 5, 6, 6),
            sh.box(13, 13, 14, 14),
            sh.box(0, 1, 1, 2),
            sh.box(1, 1, 5, 5),
            sh.box(8.5, 8.5, 9, 9),
        ]
        self.assertEqual(
            classify(
                sh.from_wkt([g.wkt for g in boxes]), (sh.STRtree(shapes), shapes)
            ).tolist(),
            [0, -1, -2, -2, -2],
        )
