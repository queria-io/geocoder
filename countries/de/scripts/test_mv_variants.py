import unittest

from mv_variants import pairs


class Variants(unittest.TestCase):
    def test_unique_prefix_and_disjoint_municipalities(self):
        long = [("Anton-Muster-Str.", i) for i in range(5)]
        short = [("Musterstraße", 6), ("Musterstr.", 7)]
        self.assertEqual(
            list(pairs(long + short)), [("anton-muster-straße", "musterstraße")]
        )
        for rows in (
            long + short[:1] * 3,
            long + short + [("Musterstr.", 0)],
            long + short + [("Alfred-Muster-Straße", 8)],
        ):
            self.assertEqual(list(pairs(rows)), [])
