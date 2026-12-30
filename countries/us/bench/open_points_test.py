"""Check address projections using public facilities and synthetic IDs."""

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import open_points as sites


class OpenPoints(unittest.TestCase):
    def test_capitol(self):
        point = {
            "attributes": {
                "OBJECTID": 1,
                "AddNum": 700,
                "StPreDir": "W",
                "StName": "Jefferson",
                "StSuffix": "St",
                "CommName": "Boise",
                "Zip4": "83702",
            },
            "geometry": {"x": -116.20, "y": 43.62},
        }
        r = sites.project("ada", point)
        self.assertEqual(r[1:6], ("700", "W JEFFERSON ST", "Ada", "BOISE", "83702"))
        self.assertEqual(r[8], "Site address")
        del point["geometry"]
        self.assertIsNone(sites.project("ada", point))

    def test_parcel(self):
        row = {
            "attributes": {
                "OBJECTID": 1,
                "ADDNUM": "203",
                "PREFIX": "S",
                "STREETNAME": "Farwell",
                "STREETTYPE": "St",
                "PLACENAME": "CITY OF Eau Claire",
                "ZIPCODE": "54701",
                "LONGITUDE": -91.50,
                "LATITUDE": 44.81,
            }
        }
        result = sites.project("wi55035", row)
        self.assertEqual((result[4], result[8]), ("EAU CLAIRE", "Parcel center"))
        row["attributes"]["ZIPCODE"] = None
        self.assertIsNone(sites.project("wi55035", row))

    def test_changed_rights(self):
        with (
            patch.object(
                sites,
                "fetch",
                return_value={"owner": "AdaCountyGIS", "licenseInfo": "Changed"},
            ),
            self.assertRaisesRegex(ValueError, "license"),
        ):
            sites.verify(sites.sources["ada"], [])

    def test_reject_partial_ids(self):
        with (
            patch.object(sites, "verify", return_value="https://example.org"),
            patch.object(
                sites,
                "fetch",
                side_effect=[
                    {"objectIds": [1, 2]},
                    {"features": [], "spatialReference": {"wkid": 4326}},
                ],
            ),
            self.assertRaisesRegex(ValueError, "Incomplete"),
        ):
            list(sites.pages("ada", []))

    def test_reject_wrong_state_and_hash(self):
        with tempfile.TemporaryDirectory() as d, patch.object(sites, "root", Path(d)):
            path = Path(d) / "sites-ada.parquet"
            path.write_bytes(b"example")
            path.with_suffix(".json").write_text(
                json.dumps(
                    {
                        "source": sites.sources["ada"],
                        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                    }
                )
            )
            roads = [Path(d) / "roads/16001.parquet"]
            self.assertEqual(sites.verified("ada", "ID", roads), path)
            with self.assertRaises(ValueError):
                sites.verified("ada", "WI", roads)
            path.write_bytes(b"changed")
            with self.assertRaises(ValueError):
                sites.verified("ada", "ID", roads)

    def test_alternate_object_id(self):
        source = sites.sources["dekalb"]
        feature = {
            "attributes": {
                "FID": 42,
                "ADDRNUM": "700",
                "FULLNAME": "W Jefferson St",
                "ZIPCODE": "83702",
            },
            "geometry": {"x": -116.2, "y": 43.62},
        }
        self.assertEqual(
            sites.project("dekalb", feature)[0], f"LOCAL:dekalb:{source['revision']}:42"
        )
