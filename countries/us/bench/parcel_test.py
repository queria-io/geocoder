"""Verify the parcel-only build guard without source records or network calls."""

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile

import duckdb


class ParcelBuild(unittest.TestCase):
    def test_requires_matching_region_receipt_and_isolation(self):
        script = Path(__file__).resolve().parents[1] / "scripts/region.py"
        with tempfile.TemporaryDirectory() as tmp:
            cache = Path(tmp) / ".cache"
            (cache / "roads").mkdir(parents=True)
            with zipfile.ZipFile(cache / "gaz.zip", "w") as z:
                z.writestr("states.txt", "state|code\nMI|26\nOH|39\n")
            with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
                db.execute(f"copy (select 1 as n) to '{cache}/roads/26125.parquet'")
                db.execute(f"copy (select 1 as n) to '{cache}/oakland.parquet'")

            def project(state="MI", **flags):
                return subprocess.run(
                    [sys.executable, script, state],
                    cwd=tmp,
                    env={"PATH": os.environ["PATH"], "OAKLAND_PARCELS": "1", **flags},
                    capture_output=True,
                )

            def receipt(digest):
                (cache / "oakland.json").write_text(json.dumps({"sha256": digest}))

            receipt("wrong")
            bad = project(HOLDOUT="parcel")
            self.assertIn(b"Parcel snapshot mismatch", bad.stderr)
            receipt(
                hashlib.sha256((cache / "oakland.parquet").read_bytes()).hexdigest()
            )
            self.assertNotEqual(project().returncode, 0)
            self.assertNotEqual(project("OH", HOLDOUT="parcel").returncode, 0)
            self.assertNotEqual(
                project(HOLDOUT="parcel", ROAD_CODES="26163").returncode, 0
            )
            self.assertNotEqual(
                project(HOLDOUT="parcel", OMIT_POINTS="1").returncode, 0
            )
            self.assertEqual(project(HOLDOUT="parcel").returncode, 0)
            self.assertTrue((cache / "points.parquet").is_file())
