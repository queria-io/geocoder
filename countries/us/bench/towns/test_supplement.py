"""Synthetic side IDs, ranges and geometry only."""

import unittest
from supplement import additions, uncovered


class SupplementTest(unittest.TestCase):
    def setUp(self):
        self.key = "G:WI:N:CO RD A"
        self.row = dict(
            geoid="55000",
            id="1L",
            street="Co Rd A",
            prefix="N",
            zip="00000",
            parity="E",
            a=120,
            b=180,
            line=[[0, 0], [0, 1]],
        )
        self.old = {
            ("55000", "1L", "Co Rd A", "00000", "N", "E"): [
                (2024, 100, 200, [2023, 2024])
            ]
        }

    def test_direction(self):
        self.assertEqual(
            list(uncovered(200, 100, [(122, 150), (100, 110), (140, 180)])),
            [(120, 112), (200, 182)],
        )
        self.assertEqual(list(uncovered(2, 20, [(2, 50)])), [])

    def test_alias_and_gaps(self):
        rows = [(self.key, self.row), (self.key, dict(self.row, id="2R", a=100, b=118))]
        extra = list(additions(rows, self.old))
        ranges = [r for k, r, m in extra if m == "history"]
        self.assertEqual(len(ranges), 1)
        self.assertEqual((ranges[0]["a"], ranges[0]["b"]), (182, 200))
        self.assertAlmostEqual(ranges[0]["line"][0][1], 0.82)
        self.assertTrue(ranges[0]["id"].endswith("1L"))
        self.assertEqual({k for k, r, m in extra if m == "route"}, {"G:WI:N:CR A"})

    def test_keep_current_and_skip_incompatible_history(self):
        for updates in [
            dict(zip="00001"),
            dict(prefix="W"),
            dict(a=180, b=120),
            dict(parity="O"),
        ]:
            row = dict(self.row, **updates)
            self.assertEqual(
                list(additions([(self.key, row), ("G:WI:N:CR A", row)], self.old)), []
            )


if __name__ == "__main__":
    unittest.main()
