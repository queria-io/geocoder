"""Test page validation and reproducibility without contacting the publisher."""

import csv
import gzip
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import nrw


class NRWTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        constants = patch.multiple(nrw, ROOT=self.root, EXPECTED=3, LIMIT=2)
        constants.start()
        self.addCleanup(constants.stop)
        self.page(0, ["first", "second"])
        self.page(2, ["third"])

    def page(self, offset, ids, stamp="a"):
        features = [
            {
                "id": name,
                "geometry": {"type": "Point", "coordinates": [7, 51]},
                "properties": {
                    "qua": "A",
                    "gmd": "Sample",
                    "kreis": "Region",
                    "str": "Example",
                    "hnr": "1",
                    "adz": None,
                    "datum": "2026-01-01",
                },
            }
            for name in ids
        ]
        (self.root / f"{offset:07d}.json").write_text(
            json.dumps({"features": features, "timeStamp": stamp, "numberMatched": 3})
        )

    @patch("requests.Session.get", side_effect=AssertionError("Unexpected network"))
    def test_resume_and_stable_archive(self, _):
        path = self.root / "test.zip"
        nrw.collect(path)
        before = path.read_bytes()
        first = self.root / "0000000.json"
        first.with_suffix(".json.gz").write_bytes(gzip.compress(first.read_bytes()))
        first.unlink()
        self.page(2, ["third"], stamp="b")
        nrw.collect(path)
        self.assertEqual(before, path.read_bytes())
        with zipfile.ZipFile(path) as z:
            rows = list(
                csv.DictReader(
                    io.StringIO(z.read("gebref.csv").decode()), delimiter=";"
                )
            )
        self.assertEqual([r["oid"] for r in rows], ["first", "second", "third"])

    def test_duplicate_or_short_page(self):
        for ids in [["a", "a"], ["a"]]:
            self.page(0, ids)
            with self.assertRaises(ValueError):
                list(nrw.pages())

    def test_blocked_publisher(self):
        empty = self.root / "blocked"
        empty.mkdir()
        (empty / "stop").touch()
        with patch.object(nrw, "ROOT", empty), self.assertRaises(RuntimeError):
            list(nrw.pages())


if __name__ == "__main__":
    unittest.main()
