import unittest

from census_fields import fields


class CensusFields(unittest.TestCase):
    def test_public_landmark(self):
        street = "1600 Pennsylvania Ave NW"
        for suffix, city, postal in [
            ("Washington, DC 20500", "Washington", "20500"),
            ("Washington, DC", "Washington", ""),
            ("DC 20500", "", "20500"),
        ]:
            self.assertEqual(
                fields(1, {"state": "DC", "address": street + ", " + suffix}),
                [1, street, city, "DC", postal],
            )

    def test_conflicting_state(self):
        with self.assertRaises(ValueError):
            fields(2, {"state": "VA", "address": "1600 Pennsylvania Ave NW, DC 20500"})
