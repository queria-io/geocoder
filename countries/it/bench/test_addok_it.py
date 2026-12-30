"""Query preparation must use only the street component."""
import unittest
from addok_it import number_first


class NumberFirst(unittest.TestCase):
    def test_move_civic_only(self):
        self.assertEqual(number_first("Via XX 12/A, 00100"),"12A Via XX, 00100")
        self.assertEqual(number_first("Via 1918 12/2, Città ZZ"),"122 Via 1918, Città ZZ")
        self.assertEqual(number_first("Via Fittizia 1/A/B, Città"),"1AB Via Fittizia, Città")

    def test_no_number_before_first_comma(self):
        for label in ("Via Fittizia, Città 12, ZZ","Via Fittizia, 00100",""):
            self.assertEqual(number_first(label),label)

    def test_subnumber_boundary(self):
        self.assertNotEqual(number_first("Via Fittizia 5/2, ZZ",True),
                            number_first("Via Fittizia 52, ZZ",True))
        self.assertEqual(number_first("Via Fittizia 5/2, ZZ",True),
                         "5slash2 Via Fittizia, ZZ")
