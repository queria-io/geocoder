"""Validate the public facility projection without real input records."""

import unittest

from pr_structures import project


class FacilityTests(unittest.TestCase):
    def setUp(self):
        self.row = {
            "address": "1 Calle …",
            "permanent_identifier": "fixture",
            "state": "PR",
            "pointlocationtype": "1",
            "city": "San Juan",
            "zipcode": "00901-1234",
            "X": "-66.1",
            "Y": "18.4",
        }

    def test_preserves_source_identifier_and_zip(self):
        self.assertEqual(
            project(self.row),
            (
                "USGS-NSD-20260227:fixture",
                "1",
                "Calle …",
                "San Juan",
                "00901",
                18.4,
                -66.1,
            ),
        )

    def test_excludes_unverified_positions_and_mail_labels(self):
        for name, value in [
            ("state", "FL"),
            ("city", ""),
            ("zipcode", "12345"),
            ("pointlocationtype", "4"),
            ("permanent_identifier", ""),
            ("X", "0"),
            ("address", "1 Calle … KM 3"),
            ("address", "0 Avenida …"),
            ("address", "PR-3 KM 2"),
            ("address", "1 Calle … #2"),
        ]:
            with self.subTest(field=name, value=value):
                self.assertIsNone(project({**self.row, name: value}))
