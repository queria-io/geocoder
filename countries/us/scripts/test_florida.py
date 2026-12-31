"""Offline checks for the direct parcel trial and legacy source separation."""

import io
import unittest
from unittest.mock import patch

import florida


class FloridaTest(unittest.TestCase):
    def test_release_and_county_are_part_of_the_source_id(self):
        features = {
            "OBJECTID": 0,
            "PHY_ADDR1": "1 EXAMPLE WAY",
            "PHY_CITY": "Example",
            "PHY_ZIPCD": 32000,
        }
        ids = set()
        for code, (version, url, digest) in florida.portal.items():
            number, name = florida.counties[code]
            self.assertRegex(digest, r"^[0-9a-f]{64}$")
            filename = name.lower().replace(" ", "") + "_" + version + ".zip"
            self.assertTrue(url.endswith("/" + filename))
            row = florida.project(code, features, {"x": -82, "y": 29})
            self.assertEqual(row[0], f"FLDOR:{version}:{number}:0")
            self.assertEqual(row[3], name)
            ids.add(row[0])
        self.assertEqual(len(ids), len(florida.portal))
        self.assertEqual(florida.version("12095"), florida.revision)

    def test_changed_archive_is_rejected_before_projection(self):
        with patch("urllib.request.build_opener") as opener, patch("time.sleep"):
            opener.return_value.open.return_value = io.BytesIO(b"changed")
            with self.assertRaisesRegex(ValueError, "changed PTO"):
                list(florida.parcel_rows("12121", []))
