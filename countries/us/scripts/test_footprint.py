import unittest
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch

import shapely as sh
from footprint import choose, verify


class FootprintTest(unittest.TestCase):
    def test_require_one_complete_footprint(self):
        parcel = sh.box(0, 0, 10, 10)
        inside = sh.box(1, 1, 2, 2)
        crossing = sh.box(9, 1, 11, 2)
        self.assertEqual(choose(sh.STRtree([inside]), parcel), 0)
        for shapes in [
            [],
            [crossing],
            [sh.box(0, 1, 3, 4)],
            [inside, crossing],
            [inside, sh.box(3, 3, 4, 4)],
        ]:
            self.assertIsNone(choose(sh.STRtree(shapes), parcel))

    def test_holes_and_invalid_parcels(self):
        ring = sh.box(0, 0, 8, 8).difference(sh.box(1, 1, 5, 5))
        tree = sh.STRtree([sh.box(2, 2, 3, 3)])
        self.assertIsNone(choose(tree, ring))
        self.assertIsNone(choose(tree, sh.Polygon([(0, 0), (8, 8), (8, 0), (0, 8)])))

    def test_reject_changed_snapshot(self):
        with TemporaryDirectory() as td, patch("footprint.PINS", {"page": "bad"}):
            (Path(td) / "page").write_bytes(b"unreviewed")
            with self.assertRaises(ValueError):
                verify(Path(td))

    def test_cluster_must_improve_all_distances(self):
        parcel = sh.box(0, 0, 20, 20)
        shapes = [sh.box(1, 1, 2, 2), sh.box(3, 3, 4, 4)]
        tree = sh.STRtree(shapes)
        self.assertEqual(choose(tree, parcel, sh.Point(12, 12)), 1)
        self.assertIsNone(choose(tree, parcel, sh.Point(2.5, 2.5)))
        crossing = sh.STRtree([*shapes, sh.box(19, 1, 21, 2)])
        self.assertIsNone(choose(crossing, parcel, sh.Point(12, 12)))
