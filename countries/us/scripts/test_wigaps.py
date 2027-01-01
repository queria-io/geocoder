"""Synthetic Wisconsin parcel trial fixtures."""

import unittest
from pathlib import Path

import duckdb
from jinja2 import Template

ROOT = Path(__file__).resolve().parents[1]


class ParcelEvidence(unittest.TestCase):
    def setUp(self):
        self.db = duckdb.connect(config={"memory_limit": "256MB"})
        self.addCleanup(self.db.close)
        self.db.execute("create table streets(street varchar, name_key varchar)")

    def test_trunks(self):
        self.db.execute("""
          insert into streets values ('a','STH 1'),('b','SR 1'),('c','USH 1'),('d','CTH AB');
          create view locations as select 'LOCAL:'||i as id, street,house,'00000' as zip,
             'Interior footprint (inferred)' as placement, 'fixture' as provider
             from (values (1,'a','1'),(2,'b','1'),(3,'c','1'),(4,'d','2'),
                          (5,'a','3'),(6,'a','3')) t(i,street,house)
        """)
        macro = (ROOT / "macros/trunk_keys.sql").read_text()
        sql = Template(macro + "{{ trunk_keys() }}").render(ref=str)
        self.assertEqual(
            self.db.execute(
                "with start_cte as (select 1) "
                + sql
                + " select name_key from trunks order by 1"
            ).fetchall(),
            [("COUNTY HWY AB",), ("CR AB",), ("US 1",)],
        )

    def test_zip(self):
        self.db.execute("""
          insert into streets values ('a','A'),('b','A');
          create view source_locations as select 'LOCAL:wi12-55081:'||i as id,
            house, 'a' as street, zip, 'fixture' as provider, i!=1 as recovered
            from (values (1,'2','00001'),(2,'2',null),(3,'4',null),(4,'6',null),
              (5,'3',null),(6,'20',null),(7,'X',null)) t(i,house,zip);
          create view roads as select 'b' as street, 'side' as id,* from (values
            ('55081',8,2,'E','00001'),('55081',6,8,'B','00002'),
            ('55081',7,7,'B','00003'),('55037',1,20,'B','00004')
          ) t(geoid,a,b,parity,zip)
        """)
        model = (ROOT / "models/addresses.sql").read_text()
        block = model.split("), supported as (", 1)[1].split("{% endif %}", 1)[0]
        sql = Template(block.replace("'.cache/roads.parquet'", "roads")).render(
            ref=str, clean=str
        )
        result = self.db.execute(
            "with supported as ("
            + sql
            + ") select right(id,1),zip from locations order by 1"
        ).fetchall()
        self.assertEqual(result, [("1", "00001"), ("3", "00001")])

    def test_compass_keys(self):
        self.db.execute("""
          insert into streets values ('a','A RD'),('b','N A RD'),('c','W C RD'),
            ('d','USH 1'),('e','STH 1'),('f','S STATE HWY 1');
          create view locations as select 'LOCAL:'||i as id, street, house,'00000' as zip,
             'Interior footprint (inferred)' as placement, 'fixture' as provider
             from (values (1,'a','1N'),(2,'b','1'),(3,'a','2E'),(4,'a','3A'),
                          (5,'a','4S'),(6,'a','4S'),(7,'c','5W'),(8,'a','6N'),
                          (9,'d','7E'),(10,'e','8S'),(11,'f','8'),(12,'d','9A')) t(i,street,house);
          create view roads as select '00000' as zip, 'b' as street
        """)
        macro = (
            (ROOT / "macros/parcel_keys.sql")
            .read_text()
            .replace("'.cache/roads.parquet'", "roads")
        )
        sql = Template(macro + "{{ parcel_keys() }}").render(
            ref=str, env_var={"WI_GAPS": "1"}.get
        )
        self.assertEqual(
            self.db.execute(
                "with start_cte as (select 1) "
                + sql
                + " select house,name_key from alternate order by 1,2"
            ).fetchall(),
            [
                ("2", "E A RD"),
                ("3", "A A RD"),
                ("6", "N A RD"),
                ("7", "E UNITED STATES HWY 1"),
                ("7", "E USH 1"),
                ("8", "S STH 1"),
                ("9", "A USH 1"),
            ],
        )
        legacy = Template(macro + "{{ parcel_keys() }}").render(
            ref=str, env_var={"PARCEL_LOCALITY": "1"}.get
        )
        self.assertEqual(
            self.db.execute(
                "with start_cte as (select 1) "
                + legacy
                + " select house from alternate order by 1"
            ).fetchall(),
            [("2",), ("6",), ("7",), ("8",)],
        )
