"""Synthetic projection and main-entrance constraints."""
import copy
import csv
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

import duckdb

sys.path.insert(0,"scripts")
from entrances import trento_rows, unpack_trento


class Entrances(unittest.TestCase):
    def setUp(self):
        self.data = {
            "crs":{"properties":{"name":"urn:ogc:def:crs:EPSG::25832"}},
            "features":[{"geometry":{"type":"Point","coordinates":[665000,5100000]},
                         "properties":dict(strada=1,desvia="Via Fittizia",civico_num=5,civico_let="2",
                                           civico_alf="5/2",cap="38121",tipo_num="principale",
                                           ingresso="altro",sobborgo="Fittizio")}],
        }

    def test_projection_and_qualifier(self):
        row, = trento_rows(self.data)
        self.assertEqual(row[3:6],["5","2","38121"])
        self.assertTrue(11<row[6]<12 and 45<row[7]<47)
        self.data["features"][0]["properties"]["civico_alf"]="52"
        with self.assertRaises(ValueError):
            list(trento_rows(self.data))

    def test_reject_unknown_crs_and_role(self):
        for part in ("crs","role"):
            data = copy.deepcopy(self.data)
            if part=="crs":
                data["crs"]["properties"]["name"]="EPSG:4326"
            else:
                data["features"][0]["properties"]["tipo_num"]="unknown"
            with self.assertRaises(ValueError):
                list(trento_rows(data))

    def test_pin_member(self):
        with TemporaryDirectory() as work:
            path = Path(work)/"test.part"
            with ZipFile(path,"w") as archive:
                archive.writestr("civici_web.geojson",b"{}")
            unpack_trento(path)
            self.assertEqual(path.read_bytes(),b"{}")

    def test_unique_main_required(self):
        sql = Path("models/entrances.sql").read_text().split("copy (from trento")[0]
        for roles in [("secondario",),("principale","principale"),("secondario","principale")]:
            with TemporaryDirectory() as work, duckdb.connect(config={"memory_limit":"256MB","threads":1}) as db:
                path = Path(work)/"data.csv"
                with path.open("w",newline="") as f:
                    out = csv.writer(f)
                    out.writerow("id road_id street num suffix cap lon lat tipo_num ingresso sobborgo".split())
                    for i,role in enumerate(roles,1):
                        out.writerow([i,1,"Via Fittizia",1,"","38121",11,46,role,"altro","Fittizio"])
                query = sql.replace(".cache/trento-selected.csv",str(path))
                if roles.count("principale")==1:
                    db.execute(query).fetchall()
                else:
                    with self.assertRaisesRegex(duckdb.Error,"Review Trento"):
                        db.execute(query).fetchall()
