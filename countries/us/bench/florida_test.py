"""Exercise projections using the Florida Capitol and synthetic parcel IDs."""

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import florida


class Florida(unittest.TestCase):
    def test_situs(self):
        point = {"x": -84.28, "y": 30.44}
        row = {
            "OBJECTID": 1,
            "PHY_CITY": "Tallahassee",
            "PHY_ADDR1": "400 S Monroe St",
            "PHY_ZIPCD": 32399,
        }
        with patch.dict(florida.counties, {"test": (0, "Leon")}):
            self.assertEqual(
                florida.project("test", row, point)[1:3], ("400", "S MONROE ST")
            )
            self.assertIsNone(florida.project("test", row, None))
            for field, value in [
                ("PHY_ZIPCD", 0),
                ("PHY_ADDR1", "0"),
                ("PHY_ADDR1", None),
            ]:
                self.assertIsNone(florida.project("test", {**row, field: value}, point))

    def test_snapshot(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            patch.object(florida, "root", Path(tmp)),
        ):
            dest = Path(tmp) / "florida-12027.parquet"
            roads = [Path(tmp) / "roads/12027.parquet"]
            dest.write_bytes(b"test")
            receipt = {
                "county": "12027",
                "revision": florida.revision,
                "sha256": hashlib.sha256(b"test").hexdigest(),
            }
            dest.with_suffix(".json").write_text(json.dumps(receipt))
            self.assertEqual(florida.verified("12027", roads), dest)
            with self.assertRaises(ValueError):
                florida.verified("12027", [])
            dest.write_bytes(b"changed")
            with self.assertRaises(ValueError):
                florida.verified("12027", roads)

    def test_repeated_id(self):
        responses = [
            {"count": 2},
            {"objectIds": [1, 2]},
            {
                "spatialReference": {"wkid": 4326},
                "features": [{"attributes": {"OBJECTID": 1}}] * 2,
            },
        ]
        with tempfile.TemporaryDirectory() as tmp:

            def get(name, url):
                path = Path(tmp) / name
                path.write_text(json.dumps(responses.pop(0)))
                path.with_suffix(".json").write_text(
                    json.dumps(
                        {
                            "url": url,
                            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                        }
                    )
                )
                return path

            with (
                patch.object(florida, "get", get),
                self.assertRaisesRegex(ValueError, "Incomplete parcel page"),
            ):
                list(florida.pages("12027", []))

    def test_denial_is_terminal(self):
        for status in (403, 429):
            with patch.object(
                florida, "get", side_effect=RuntimeError(f"HTTP {status}")
            ) as fetch:
                with self.assertRaises(RuntimeError):
                    florida.download("page", "url")
                fetch.assert_called_once()

    def test_distinct_centers(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            patch.object(florida, "root", Path(tmp)),
            patch.object(florida, "check_revision"),
            patch.object(florida, "connect", return_value=None),
        ):
            import duckdb

            row = {
                "PHY_CITY": "Tallahassee",
                "PHY_ADDR1": "400 S Monroe St",
                "PHY_ZIPCD": 32399,
            }
            points = [
                ({**row, "OBJECTID": i}, {"x": x, "y": 30.44})
                for i, x in enumerate([-84.28, -84.27])
            ]
            points.append(
                (
                    {**row, "OBJECTID": 2, "PHY_ADDR1": "500 S Bronough St"},
                    {"x": -84.28, "y": 30.43},
                )
            )
            with (
                patch.dict(florida.counties, {"test": (0, "Leon")}),
                patch.object(florida, "pages", return_value=points),
            ):
                florida.build("test")
                with duckdb.connect(
                    config={"memory_limit": "256MB", "threads": 1}
                ) as db:
                    self.assertEqual(
                        db.execute(
                            f"select house from '{tmp}/florida-test.parquet'"
                        ).fetchall(),
                        [("500",)],
                    )
