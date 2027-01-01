"""Check road-side evidence with synthetic parcel rows."""

import unittest
from pathlib import Path

import duckdb
from jinja2 import Template
from parcel_edges import supports
from wigaps import site_name


class ParcelRoads(unittest.TestCase):
    def test_site_number(self):
        row = {"ADDNUM": 2, "ADDNUMPREF": None, "SITEADRESS": " 2   W A RD "}
        self.assertEqual(site_name(row), "W A RD")
        for text in ("20 A RD", "2A B RD", "2 A RD UNIT 3", "2 A RD #4", None):
            self.assertIsNone(site_name(dict(row, SITEADRESS=text)))
        self.assertIsNone(site_name(dict(row, ADDNUMPREF="N")))

    def test_side(self):
        edge = dict(
            ZIPL="00001",
            ZIPR="00002",
            LFROMADD="8",
            LTOADD="2",
            RFROMADD="1",
            RTOADD="8",
        )
        self.assertEqual(supports(edge, 4, "00001"), "L")
        self.assertIsNone(supports(edge, 3, "00001"))
        self.assertIsNone(supports(edge, 10, "00001"))
        self.assertIsNone(supports(edge, 4, "00003"))
        self.assertEqual(supports(edge, 3, "00002"), "R")
        edge["LTOADD"] = None
        self.assertIsNone(supports(edge, 4, "00001"))

    def test_occupied_duplicate_and_uncorroborated(self):
        macro = (
            Path(__file__).resolve().parents[1] / "macros/parcel_edges.sql"
        ).read_text()
        sql = (
            Template(macro + "{{ parcel_edges() }}")
            .render(ref=str)
            .replace(
                "read_csv('.cache/frontage.csv',header=true,all_varchar=true)",
                "observations",
            )
        )
        with duckdb.connect(config={"memory_limit": "256MB"}) as db:
            db.execute("""
            create view locations as select id, house, zip,'A' street,'fixture' provider from
              (values (1,'2E','00001'),(2,'4E','00001'),(3,'6E','00001'),(4,'6E','00001'),
               (5,'8E','00002'),(6,'10E','00001')) t(id,house,zip);
            create view streets as select * from (values ('A','A'),('B','B'),('C','E B')) t(street,name_key);
            create view alternate as select '4' house,'00001' zip,'E B' name_key;
            create view trunks as select * from alternate where false;
            create view observations as select id,'B' street,'source' evidence from locations
              union all select id,'C','source' from locations
              union all select 5,'B','duplicate'
              union all select 5,'B','WLIP V12 SITEADRESS'
              union all select 2,'C','WLIP V12 SITEADRESS';
            """)
            self.assertEqual(
                db.execute(
                    "with start_cte as (select 1) "
                    + sql
                    + " select id,house,name_key from frontage order by 1"
                ).fetchall(),
                [(1, "2", "E B"), (5, "8", "B"), (6, "10", "E B")],
            )
