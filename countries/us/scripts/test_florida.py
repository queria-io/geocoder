"""Offline checks for the direct parcel trial and legacy source separation."""

import io
import tempfile
import unittest
from pathlib import Path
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
        with (
            tempfile.TemporaryDirectory() as d,
            patch.object(florida, "root", Path(d)),
            patch("urllib.request.build_opener") as opener,
            patch("time.sleep"),
        ):
            opener.return_value.open.return_value = io.BytesIO(b"changed")
            with self.assertRaisesRegex(ValueError, "changed PTO"):
                list(florida.parcel_rows("12121", []))

    def test_empty_shape_does_not_shift_later_records(self):
        from types import SimpleNamespace
        from unittest.mock import Mock, call

        import shapefile

        reader = Mock()
        reader.iterRecords.return_value = [
            SimpleNamespace(oid=i, PHY_ADDR1="Example", PHY_ZIPCD=32000)
            for i in (0, 2, 3)
        ]
        shape = SimpleNamespace(shapeType=shapefile.POLYGON)
        reader.shape.side_effect = [
            shape,
            shapefile.ShapefileException(
                "requires non-empty points or non-empty lines"
            ),
            shape,
        ]
        receipt = {}
        rows = list(florida.parcel_shapes(reader, receipt))
        self.assertEqual([r.oid for r, _ in rows], [0, 3])
        self.assertEqual(receipt["empty_shapes"], 1)
        self.assertEqual(reader.shape.call_args_list, [call(0), call(2), call(3)])
        reader.shape.side_effect = shapefile.ShapefileException("invalid header")
        with self.assertRaisesRegex(shapefile.ShapefileException, "invalid header"):
            list(florida.parcel_shapes(reader, {}))
