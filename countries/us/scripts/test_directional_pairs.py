"""Exercise directional range construction with synthetic, isolated inputs."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import duckdb
from jinja2 import Template


class DirectionalPairs(unittest.TestCase):
    def test_partitions(self):
        macro = Template(Path("macros/parcel_pairs.sql").read_text()).make_module(
            {"ref": lambda name: name}
        )
        with (
            TemporaryDirectory() as tmp,
            duckdb.connect(config={"threads": 1, "memory_limit": "512MB"}) as db,
        ):
            db.execute("create table streets as select 'X' street, 'X' name_key")
            db.execute(f"""copy (select 't' id, '00001' geoid, 'X' street,
                '00000' zip, '10' a, '50' b, 'E' parity) to '{tmp}/roads.parquet' (format parquet)""")
            db.execute(f"""copy (select '00001' geoid, 'X' street, 0.0 lat, *
              from (values
                ('a',10,'N','00000',0.0), ('b',14,'N','00000',0.001),
                ('c',12,'W','00000',0.002), ('d',11,'N','00000',0.003),
                ('e',12,'N','00001',0.004), ('f',20,'N','00000',0.5),
                ('g',30,'N','00000',0.502), ('h',30,'N','00000',0.503)
              ) p(id,n,axis,zip,lng)) to '{tmp}/support.parquet' (format parquet)""")
            sql = macro.parcel_pairs(True).replace(".cache/", tmp + "/")
            rows = db.execute(
                "with seed as (select 1) " + sql + " select k,v from directional_bounds"
            ).fetchall()
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0][0], "D:N:00000:X")
            (pair,) = json.loads(rows[0][1])["bounds"]
            self.assertEqual(
                (pair["first_id"], pair["last_id"], pair["hi"]), ("a", "b", 14)
            )


if __name__ == "__main__":
    unittest.main()
