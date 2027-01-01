"""Check supplemental ranges without reading live address data."""

import json
import unittest
from pathlib import Path

import duckdb
import jinja2


class RangeGapTest(unittest.TestCase):
    def test_only_unoccupied_same_parity_interiors(self):
        root = Path(__file__).resolve().parents[1] / "bench/gaps"

        def query(model):
            sql = jinja2.Template((root / f"{model}.sql").read_text()).render(
                config=lambda **kwargs: "", ref=str
            )
            return sql.replace("'.cache/points.parquet'", "points").replace(
                "'.cache/roads.parquet'", "roads"
            )

        with duckdb.connect(config={"threads": 1, "memory_limit": "256MB"}) as db:
            db.execute("""
                create table streets as select 'X' street, 'X' name_key;
                create table points as
                select id,house,'X' street,'00000' zip,0.0 lat,x lng,
                    'Structure - Rooftop' placement,'ACTIVE' lifecycle
                from (values ('p','10',0.000),('q','18',0.001)) t(id,house,x);
                create table roads as
                select '1L' id,'00001' geoid,'X' street,'00000' zip,
                    10 a,2 b,'E' parity,'[[0,0],[0.001,0]]' line
            """)
            db.execute("create view intervals as " + query("intervals"))
            db.execute("create view candidates as " + query("entries"))

            def read():
                return [
                    json.loads(v)
                    for (v,) in db.execute("select v from candidates").fetchall()
                ]

            (row,) = read()
            self.assertEqual((row["a"], row["b"], row["parity"]), (10, 18, "E"))
            self.assertIn("|p|q|", row["id"])
            # A second range on the same side, with a different numbering system.
            db.execute(
                "insert into roads select * replace(100 as a,110 as b) from roads"
            )
            self.assertEqual(read(), [row])
            db.execute("update roads set a=16,b=12 where a=100")
            self.assertFalse(read())
            db.execute("update roads set parity='O' where a=16")
            self.assertEqual(read(), [row])
            for update in [
                "zip='00001'",
                "lng=1",
                "lifecycle='RETIRED'",
                "placement='Linear Geocode'",
                "house='17'",
            ]:
                db.execute("begin")
                db.execute(f"update points set {update} where id='q'")
                self.assertFalse(read())
                db.execute("rollback")
            db.execute("insert into points select * from points where id='q'")
            self.assertFalse(read())
