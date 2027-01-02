"""Exercise the opt-in catalog merge with synthetic records."""

import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import duckdb

from catalog import verify


class MergeTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.db = duckdb.connect(config={"memory_limit": "256MB", "threads": 1})
        self.addCleanup(self.db.close)
        self.write(
            "points", "select 'FLDOR:1' id, '12005' parcel_county, null::varchar postal"
        )
        self.write("roads", "select '12057' geoid")
        self.write(
            "sites-hillsborough", "select 'LOCAL:1' id, 'Site address' placement"
        )
        digest = hashlib.sha256(
            (self.root / "sites-hillsborough.parquet").read_bytes()
        ).hexdigest()
        change = patch.object(verify, "SITE_SHA256", digest)
        change.start()
        self.addCleanup(change.stop)

    def write(self, name, query):
        self.db.execute(
            f"copy ({query}) to ? (format parquet)",
            [str(self.root / (name + ".parquet"))],
        )

    def test_merge(self):
        verify.add_sites(self.db, self.root)
        rows = self.db.execute(
            "select id,postal,placement from read_parquet(?) order by id",
            [str(self.root / "points.parquet")],
        ).fetchall()
        self.assertEqual(
            rows, [("FLDOR:1", None, None), ("LOCAL:1", None, "Site address")]
        )

    def test_overlap(self):
        self.write("points", "select '12057' parcel_county")
        with self.assertRaisesRegex(ValueError, "Overlapping"):
            verify.add_sites(self.db, self.root)

    def test_missing_roads(self):
        self.write("roads", "select '12005' geoid")
        with self.assertRaisesRegex(ValueError, "Missing"):
            verify.add_sites(self.db, self.root)

    def test_wrong_release(self):
        self.write("sites-hillsborough", "select 1 id")
        with self.assertRaisesRegex(ValueError, "Unexpected"):
            verify.add_sites(self.db, self.root)
