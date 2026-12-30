import unittest

import numpy as np
from entrance_probe import intersection, number


class Bearings(unittest.TestCase):
    def test_intersection(self):
        rows = [
            {"X-Ori": str(x), "Y-Ori": "0", "H-Sensor": str(h)}
            for x, h in [(-1, 45), (0, 0), (1, -45)]
        ]
        point, error = intersection(rows, [4096] * 3, "Ori")
        np.testing.assert_allclose(point, [0, 1], atol=1e-8)
        self.assertLess(error, 1e-8)
        with self.assertRaises(ValueError):
            intersection(rows, [0] * 3, "Ori")
        with self.assertRaises(ValueError):
            intersection([rows[0]] * 3, [4096] * 3, "Ori")

    def test_decimal(self):
        self.assertEqual(number("1,5"), 1.5)
        with self.assertRaises(ValueError):
            number("nan")
