"""Check county, parity and ambiguity boundaries in the pair projection."""

from pathlib import Path
import unittest
from jinja2 import Environment
import duckdb


class ParcelPairs(unittest.TestCase):
    def test_pairs(self):
        env = Environment()
        env.globals["ref"] = lambda name: name
        macro = Path(__file__).resolve().parents[1] / "macros/parcel_pairs.sql"
        sql = (
            env.from_string(macro.read_text())
            .module.parcel_pairs()
            .replace("'.cache/roads.parquet'", "roads")
        )
        with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
            db.execute("""
            create table streets as select 'TEST' street, 'TEST' name_key;
            create table roads as select 'TEST' street, id,geoid,zip,parity,10 a,30 b
              from (values ('ok','55001','00001','E'),('other','55002','00001','E'),
                ('odd','55001','00001','O'),('zip','55001','00002','E')) t(id,geoid,zip,parity);
            """)
            result = db.execute(
                """
              with locations as (
                select 'TEST' street, 'LOCAL:wi55001:'||i id, 'Parcel center' placement,
                n::varchar house,0 lat,0 lng,'00001' zip from
                (values (1,10),(2,11),(3,16),(4,20),(5,20),(6,28)) t(i,n))
            """
                + sql
                + " select id, len(bounds), bounds[1].lo, bounds[1].hi from supports"
            ).fetchall()
            self.assertEqual(result, [("ok", 1, 10, 16)])
