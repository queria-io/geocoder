"""Exercise county and release guards using a synthetic DBF with no personal data."""

import hashlib
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import shapefile
import wibulk
from open_points import project, sources


class BulkTest(unittest.TestCase):
    def test_projection(self):
        with tempfile.TemporaryDirectory() as td, patch.dict(sources):
            p = Path(td) / "county.zip"
            dbf = p.with_suffix(".dbf")
            with shapefile.Writer(dbf=str(dbf)) as f:
                for field in wibulk.FIELDS:
                    f.field(field, "C", size=20)
                f.field("EXTRA", "C")
                f.record(
                    "123",
                    "W",
                    "1",
                    "",
                    "",
                    "TEST",
                    "RD",
                    "",
                    "",
                    "00000",
                    "-90",
                    "43",
                    "ignored",
                )
            with zipfile.ZipFile(p, "w") as z:
                z.write(dbf, "data.dbf")
            key = wibulk.register("55123")
            sha = hashlib.sha256(p.read_bytes()).hexdigest()
            Path(str(p) + ".json").write_text(
                json.dumps({"url": sources[key]["url"], "sha256": sha})
            )
            with self.assertRaises(ValueError):
                list(wibulk.records(p, key, []))
            with patch.dict(wibulk.RELEASES, {"55123": sha}):
                (row,) = wibulk.records(p, key, [])
                self.assertNotIn("EXTRA", row["attributes"])
                self.assertEqual(
                    project(key, row)[:3], ("LOCAL:wi12-55123:1200:1", "W1", "TEST RD")
                )
                with (
                    patch.dict(sources[key], {"code": "55025"}),
                    patch.dict(wibulk.RELEASES, {"55025": sha}),
                    self.assertRaises(ValueError),
                ):
                    list(wibulk.records(p, key, []))
