"""Offline PTO catalog and projection checks with synthetic parcel geometry."""

import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import duckdb
import pto
import shapefile
from pyproj import CRS


class PtoTest(unittest.TestCase):
    def test_reviewed_releases_only(self):
        self.assertEqual(len(pto.catalog), 67)
        self.assertEqual(len({v[0] for v in pto.catalog.values()}), 67)
        with patch.dict(pto.catalog, {"12001": [11, "Alachua", "a.zip", 1, None]}):
            self.assertNotIn("12001", pto.selected("pinned"))
            for arg in ("all", "12001", "12005,12005", ""):
                with self.assertRaises(ValueError):
                    pto.selected(arg)

    def test_source_row_and_duplicate_rejection(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            with shapefile.Writer(str(d / "example"), shapeType=shapefile.POLYGON) as w:
                w.field("CO_NO", "N", 3)
                w.field("PHY_ADDR1", "C", 40)
                w.field("PHY_CITY", "C", 40)
                w.field("PHY_ZIPCD", "C", 5)
                for i, h in enumerate(["1", "2", "1"]):
                    x = -82 + i * 0.01
                    w.poly(
                        [
                            [
                                (x, 28),
                                (x, 28.002),
                                (x + 0.002, 28.002),
                                (x + 0.002, 28),
                                (x, 28),
                            ]
                        ]
                    )
                    w.record(13, h + " EXAMPLE WAY", "Example", "32000")
            (d / "example.prj").write_text(CRS.from_epsg(4326).to_wkt("WKT1_ESRI"))
            archive = d / "input.zip"
            with zipfile.ZipFile(archive, "w") as z:
                for f in d.glob("example.*"):
                    z.write(f, f.name)
            entry = [
                13,
                "Bay",
                archive.name,
                archive.stat().st_size,
                pto.digest(archive),
            ]
            dest = d / "sites.parquet"
            with self.assertRaises(ValueError):
                pto.project_archive("12005", entry[:-1] + ["unverified"], archive, dest)
            info = pto.project_archive("12005", entry, archive, dest)
            self.assertEqual(info["rows"], 1)
            with duckdb.connect(config={"threads": 1, "memory_limit": "256MB"}) as db:
                key, x, y = db.execute(f"select id,lng,lat from '{dest}'").fetchone()
            self.assertEqual(key, "FLDOR:2026Ppar:13:1")
            self.assertAlmostEqual(x, -81.989)
            self.assertAlmostEqual(y, 28.001)
