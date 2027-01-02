"""Offline checks with synthetic points and two short pages."""

import csv
import hashlib
import importlib.util
import json
import tempfile
import unittest
from contextlib import chdir
from pathlib import Path
from unittest.mock import patch

import direct

spec = importlib.util.spec_from_file_location(
    "pages", Path(__file__).with_name("ryhti-pages.py")
)
pages = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pages)


class DeliveryTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(chdir(self.enterContext(tempfile.TemporaryDirectory())))
        self.enterContext(patch.object(pages, "SIZE", 2))
        self.enterContext(
            patch.object(pages, "get", side_effect=AssertionError("network"))
        )
        Path("models").mkdir()
        (direct.ROOT / "raw").mkdir(parents=True)
        self.fixture(["a", "b", "c"])

    def fixture(self, keys, srid="3067"):
        manifest = {"count": 3, "pages": {}}
        for n in range(2):
            page = direct.ROOT / "raw" / f"{n:03}.csv"
            with page.open("w", newline="") as f:
                writer = csv.DictWriter(
                    f, [*direct.FIELDS, "location_srid", "location_geometry_data"]
                )
                writer.writeheader()
                for key in keys[n * 2 : n * 2 + 2]:
                    writer.writerow(
                        dict(
                            address_key=key,
                            building_key="b",
                            postal_code="00100",
                            address_name_fin='Synthetic, "test"',
                            location_srid=srid,
                            location_geometry_data="POINT (500000 6700000)",
                        )
                    )
            manifest["pages"][page.name] = hashlib.sha256(page.read_bytes()).hexdigest()
        Path("models/ryhti-pages.json").write_text(json.dumps(manifest))

    def test_rerun(self):
        pages.run()
        direct.run()
        direct.run()
        data = direct.duckdb.read_parquet(str(direct.TARGET / "*/*.parquet"))
        self.assertEqual(
            data.project("longitude, postal_code, address_name_fin").fetchall(),
            [(27.0, "00100", 'Synthetic, "test"')] * 3,
        )

    def test_out_of_order(self):
        self.fixture(["a", "b", "b"])
        with self.assertRaisesRegex(ValueError, "unordered"):
            pages.run()

    def test_truncated(self):
        self.fixture(["a", "b"])
        with self.assertRaisesRegex(ValueError, "page size"):
            pages.run()

    def test_wrong_crs(self):
        self.fixture(["a", "b", "c"], "4326")
        pages.run()
        with self.assertRaisesRegex(ValueError, "geometry"):
            direct.run()

    def test_mutation(self):
        pages.run()
        (direct.ROOT / "raw/000.csv").write_text("changed")
        with self.assertRaisesRegex(ValueError, "hash mismatch"):
            direct.run()
        with self.assertRaisesRegex(ValueError, "Changed delivery"):
            pages.run()


if __name__ == "__main__":
    unittest.main()
