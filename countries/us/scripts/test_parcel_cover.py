"""Synthetic pixels and sites only."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from parcel_cover import proxies, stage

try:
    import numpy as np
    import scipy
except ImportError:
    np = None


class CoverTrialTest(unittest.TestCase):
    def test_invalid_crop_stops_build(self):
        with TemporaryDirectory() as td:
            path = Path(td) / "unexpected"
            path.write_bytes(b"wrong grid")
            with patch("parcel_cover.Path", return_value=path):
                with self.assertRaises(ValueError):
                    stage(None, None)

    @unittest.skipIf(np is None, "The optional cover build needs NumPy and SciPy")
    def test_component_uniqueness_and_disjoint_disks(self):
        arr = np.zeros((3, 13), dtype=np.uint8)
        sites = np.array(
            [[-83.27 + (x + 0.5) / 12000, 30.46 - 1.5 / 12000] for x in (1, 11)]
        )
        self.assertEqual(list(proxies(arr, sites)), [])
        arr[1, 1:3] = 50
        arr[1, 11] = 10
        result = list(proxies(arr, sites))
        self.assertEqual(len(result), 1)
        i, x, y, n = result[0]
        self.assertEqual((i, n), (0, 1))
        self.assertAlmostEqual(x, -83.27 + 2 / 12000)
        self.assertAlmostEqual(y, sites[0, 1])
        arr[1, 4] = 50
        self.assertEqual(list(proxies(arr, sites)), [])
        arr[:] = 0
        arr[0, 6] = 50
        self.assertEqual(list(proxies(arr, sites)), [])
