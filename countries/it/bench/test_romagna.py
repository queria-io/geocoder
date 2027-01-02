"""Exercise stable WFS projection with synthetic attributes only."""
import csv
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

sys.path.insert(0,"scripts")
import romagna


class ProjectionTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name)/"input.part"

    def export(self, records):
        with ZipFile(self.path,"w") as archive:
            archive.writestr("test.prj","ETRS89 / UTM zone 32N")

        def ogr(args,check):
            with Path(args[-2]).open("w",newline="") as f:
                out = csv.writer(f)
                out.writerow(["X","Y","OBJECTID","ENTE","DENOMINAZI","CIVICO","SUBCIV"])
                for rid,street in records:
                    out.writerow([12,44,rid,"01",street,"1.00","A"])

        view = (romagna.VIEWS["uvs"][0],{"01":"040007"},"ETRS89 / UTM zone 32N")
        with patch.dict(romagna.VIEWS,uvs=view),patch("subprocess.run",side_effect=ogr):
            romagna.project("uvs",self.path)
        return self.path.read_bytes()

    def test_order_and_duplicates(self):
        a,b = ("1.0","Via Test"),("2.0","Via Test Due")
        self.assertEqual(self.export([a,b]),self.export([b,a,a]))

    def test_conflicting_identifiers(self):
        with self.assertRaisesRegex(ValueError,"Conflicting"):
            self.export([("1","Via Test"),("1","Via Test Due")])

    def test_fraction(self):
        with self.assertRaises(ValueError):
            romagna.integer("12.5")
