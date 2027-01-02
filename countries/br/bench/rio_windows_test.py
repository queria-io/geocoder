"""Preserve the existing Rio samples when extending the panel sequence."""

import unittest
from rio_fetch import N, PANELS, SIZE, windows


class WindowsTest(unittest.TestCase):
    def test_disjoint(self):
        starts = sorted(start for panel in PANELS for start in windows(panel))
        self.assertEqual(len(starts), 599)
        self.assertGreaterEqual(starts[0], 1)
        self.assertLessEqual(starts[-1] + SIZE - 1, N)
        self.assertTrue(all(b - a >= SIZE for a, b in zip(starts, starts[1:])))

    def test_historical_order(self):
        for name, shift in (
            ("extra", 2),
            ("lowrise", 1),
            ("refresh", 3),
            ("bairro", 4),
        ):
            self.assertEqual(
                windows(name),
                [
                    1 + (4 * i + shift) * N // 200 - SIZE // 2
                    for i in range(49 if name == "bairro" else 50)
                ],
            )
        for name, shift in (("offset", 1), ("bridge", 3), ("lane", 5), ("cross", 7)):
            self.assertEqual(
                windows(name),
                [1 + (16 * i + shift) * N // 800 - SIZE // 2 for i in range(50)],
            )
