"""Synthetic projection tests. No publisher inputs or network required."""
from pathlib import Path
import os
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import duckdb

sys.path.insert(0, "scripts")
import lombardy


class ProjectionTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(tmp.name)
        root = Path(".cache")
        root.mkdir()
        self.db = duckdb.connect(config={"memory_limit":"256MB"})
        self.addCleanup(self.db.close)
        config = {"fake":dict(code="000001",rows=1)}
        data = patch.multiple(lombardy, cache=root, lombardy=config)
        data.start()
        extra = patch("lombardy.lodi")
        extra.start()
        self.addCleanup(extra.stop)
        valley = patch("lombardy.valley")
        valley.start()
        self.addCleanup(valley.stop)
        self.addCleanup(data.stop)

    def project(self, text):
        Path(".cache/fake.csv").write_text(text)
        lombardy.project(self.db)
        return self.db.execute("from '.cache/lombardy.parquet'").fetchone()

    def test_point(self):
        result = self.project("point,classe_top,descrizion,denominazi,numero,cap\n"
                              "POINT (10 45),VIA,TEST,OTHER,12,00001\n")
        self.assertEqual(result[1:], ("fake:1","000001","VIA TEST","12",None,"00001",10,45))

    def test_projected_entrance(self):
        row = self.project("nome_strada,civico,bis,coordinate_x,coordinatey\n"
                           "VIA TEST,12,B,520000,5047000\n")
        self.assertEqual(row[3:7], ("VIA TEST","12","B",None))
        self.assertTrue(9.25 < row[7] < 9.26 and 45.57 < row[8] < 45.59)

    def test_missing_pair(self):
        result = self.project("classetoponimo,descrizionetoponimo,numero,subalterno,cap,lon,lat\n"
                              "VIA,TEST,0,A,0,0,45\n")
        self.assertEqual(result[4:], ("0","A",None,None,None))

    def test_short_export(self):
        with self.assertRaisesRegex(ValueError,"export size"):
            self.project("classe_toponimo,nome_toponimo,numero,cap,longitude,latitude\n")

    def test_axis_order(self):
        with self.assertRaisesRegex(ValueError,"bounds"):
            self.project("classe_toponimo,nome_toponimo,numero,cap,longitude,latitude\n"
                         "VIA,TEST,1,00001,45,10\n")


class ValleyTest(unittest.TestCase):
    def test_incomplete_page(self):
        import csv
        import io
        with TemporaryDirectory() as tmp, patch.object(lombardy, "cache", Path(tmp)):
            Path(tmp, "valle0").write_text("comune,numero\n")
            with self.assertRaisesRegex(ValueError, "pagination"):
                lombardy.valley(csv.writer(io.StringIO()))
