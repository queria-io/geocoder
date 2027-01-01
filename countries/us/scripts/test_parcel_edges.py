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
            .replace("'.cache/roads.parquet'", "roads")
            .replace(
                "read_csv('.cache/frontage.csv',header=true,all_varchar=true)",
                "observations",
            )
        )
        with duckdb.connect(config={"memory_limit": "256MB"}) as db:
            db.execute("""
            create table roads(id varchar,geoid varchar,zip varchar,a int,b int,parity varchar,street varchar);
            create view locations as select id::varchar id, house, zip,'A' street,'fixture' provider from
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
                [("1", "2", "E B"), ("5", "8", "B"), ("6", "10", "E B")],
            )

            db.execute("""
            create or replace view locations as
              select 'LOCAL:wi12-00001:1200:'||n id,n||'E' house,'00001' zip,
                     'A RD' street,'fixture' provider from range(1,9) t(n);
            create or replace view streets as select street,street name_key from
              (values ('A RD'),('A RD N'),('A RD W')) t(street);
            create or replace view observations as select id,street,'source' evidence from locations where false;
            insert into roads values ('1L','00001','00001',6,2,'E','A RD N'),
              ('2R','00002','00001',2,6,'E','A RD W'),
              ('3R','00001','00002',2,6,'E','A RD W'),
              ('4R','00001','00001',6,6,'E','A RD W');
            """)
            result = db.execute(
                "with start_cte as (select 1) "
                + sql
                + " select house,name_key from frontage order by 1,2"
            ).fetchall()
            self.assertEqual(result, [("2", "E A RD N"), ("4", "E A RD N")])
            db.execute("""
            create or replace view locations as
              select 'LOCAL:wi12-00001:1200:'||n id,n||'E' house,'00001' zip,
                     'AS RD' street,'fixture' provider from range(1,9) t(n);
            create or replace view streets as select street,street name_key from
              (values ('AS RD'),('A RD')) t(street);
            insert into roads values ('5L','00001','00001',2,2,'E','A RD');
            """)
            query = (
                "with start_cte as (select 1) "
                + sql
                + " select house,name_key from frontage order by 1,2"
            )
            self.assertEqual(db.execute(query).fetchall(), [])
            db.execute("insert into roads values ('6L','00001','00001',4,4,'E','A RD')")
            self.assertEqual(
                db.execute(query).fetchall(), [("2", "E A RD"), ("4", "E A RD")]
            )
            providers = db.execute(
                "with start_cte as (select 1) "
                + sql
                + " select provider from frontage order by house"
            ).fetchall()
            self.assertEqual(
                providers,
                [
                    ("fixture + TIGER2026 ADDRFEAT:5L",),
                    ("fixture + TIGER2026 ADDRFEAT:6L",),
                ],
            )
            db.execute("""
            create or replace view locations as
              select id,house,'00001' zip,'A RD' street,'fixture' provider from
                (values ('a','2E'),('b','4S'),('c','6E'),('d','8E'),('e','8E')) t(id,house);
            create or replace view streets as select street,street name_key from
              (values ('A RD'),('E N A RD'),('E S A RD')) t(street);
            create or replace view observations as
              select id,if(id='e','E S A RD','E N A RD') street,
                if(id='c','road','WLIP V12 SITEADRESS') evidence from locations;
            create or replace view alternate as select '2' house,'00001' zip,'N A RD' name_key;
            """)
            # A recorded letter is required. Reject occupied or conflicting keys.
            self.assertEqual(
                db.execute(query).fetchall(),
                [
                    ("2", "E A RD"),
                    ("2", "E N A RD"),
                    ("4", "E N A RD"),
                    ("8", "E N A RD"),
                    ("8", "E S A RD"),
                    ("8", "N A RD"),
                    ("8", "S A RD"),
                ],
            )
