import unittest

import numpy as np
from panorama_review import holdout, overlap


class Review(unittest.TestCase):
    def test_opposite_counted_once_across_north(self):
        a = np.array([[0, 0, 355], [40, 0, 15], [20, 0, 200]])
        b = np.array([[8, 0, 174], [9, 0, 175], [40, 0, 359]])
        np.testing.assert_array_equal(overlap(a, b, 12), [True, False, False])

    def test_seam_and_omitted_mark(self):
        rows = [
            {"H-Sensor": str(angle - 180), "X-Ori": str(x), "Y-Ori": "0"}
            for x, angle in [(-1, 45), (0, 0), (1, -45), (2, -63.43494882)]
        ]
        self.assertLess(max(holdout(rows, [0] * 4, "Ori")), 0.001)
        self.assertAlmostEqual(holdout(rows, [12, 0, 0, 0], "Ori")[0], 12, places=3)
        with self.assertRaises(ValueError):
            holdout(rows[:3], [0] * 3, "Ori")
