"""Check synthetic street sides, competing keys and missing postal codes."""

import unittest
from pathlib import Path

import duckdb
import jinja2


class PointSupportTest(unittest.TestCase):
    def test_only_unique_bracketed_sites_and_unambiguous_towns(self):
        template = (
            Path(__file__).resolve().parents[1] / "models/point_support.sql"
        ).read_text()
        sql = jinja2.Template(template).render(
            config=lambda **kw: "",
            env_var={"REGION": "NY", "POINT_SUPPORT": "00001"}.get,
            ref=str,
        )
        sql = (
            sql.replace("'.cache/roads.parquet'", "roads")
            .replace("'.cache/points.parquet'", "sites")
            .replace(
                "read_csv('.cache/zbp-cities.csv',header=true,all_varchar=true)",
                "cities",
            )
        )
        with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
            db.execute("""
                create table streets as select * from (values
                    ('East …','E … ST'),('…','… ST'),('Town …','TOWN … ST')
                ) t(street,name_key);
                create table roads as select '00001' geoid, street id, street, '00000' zip,
                    14 a, 2 b, 'E' parity from streets;
                create table cities as select * from (values ('NY','00000','TOWN'),
                    ('NY','00000','OTHER'),('NY','00001','OTHER')) c(st,zip,city);
                create table sites as select *, null::varchar postal, null::varchar lifecycle
                from (values ('a','2','East …','00000','TOWN'),
                    ('b','4','East …','00000','TOWN'),('c','6','East …','00000','TOWN'),
                    ('d','8','…',null,'TOWN'),('e','9','…',null,'TOWN'),
                    ('f','10','…',null,'OTHER')) p(id,house,street,zip,city)
            """)

            def keys():
                return sorted(row[:3] for row in db.execute(sql).fetchall())

            expected = [("b", "… ST", None), ("d", "… ST", "00000")]
            self.assertEqual(keys(), expected)
            db.execute(
                "insert into sites select * replace ('g' as id) from sites where id='b'"
            )
            self.assertEqual(keys(), expected[1:])
            db.execute("update sites set street='…' where id='g'")
            self.assertEqual(keys(), expected[1:])
            db.execute("update sites set lifecycle='DELETED' where id='g'")
            self.assertEqual(keys(), expected)
            db.execute("update roads set geoid='00002'")
            self.assertEqual(keys(), [])

            db.execute("""
                insert into streets values ('Two words','TWO WORDS RD'),('Joined','TWOWORDS RD'),
                    ('Direction','N WORDS RD'),('Joined direction','NWORDS RD');
                insert into roads values ('00002','r','Two words','00000',14,2,'E'),
                    ('00001','s','Direction','00000',14,2,'E');
                insert into sites values ('j','4','Joined','00000','TOWN',null,null),
                    ('k','5','Joined','00000','TOWN',null,null),
                    ('l','6','Joined direction','00000','TOWN',null,null),
                    ('m','16','Joined','00000','TOWN',null,null);
            """)
            self.assertEqual(keys(), [("j", "TWO WORDS RD", None)])
            db.execute(
                "insert into sites select * replace ('n' as id) from sites where id='j'"
            )
            self.assertEqual(keys(), [])
