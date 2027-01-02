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

            Path(tmp, "grid").mkdir()
            Path(tmp, "states.csv").write_text("state_code,st\n00,WI\n")
            db.execute(f"""copy (select '00001' geoid,'X' street,'00000' zip,
              '[[0,0],[1,0]]' line,* from (values
                ('ok','N',14,10,'E'), ('wrong','W',10,14,'E'),
                ('odd','N',11,15,'O'), ('outside','N',14,20,'E')
              ) r(id,prefix,a,b,parity)) to '{tmp}/grid/test.parquet' (format parquet)""")
            opts = {"GRID_PARCEL_TRIAL": "1", "HOLDOUT": "prefix-pairs", "REGION": "GX"}
            grid = (
                Template(Path("models/grid.sql").read_text())
                .render(
                    config=lambda **kw: "",
                    ref=lambda name: name,
                    env_var=opts.get,
                    parcel_pairs=macro.parcel_pairs,
                )
                .replace(".cache/", tmp + "/")
            )
            rows = [
                json.loads(v)
                for k, v in db.execute(grid).fetchall()
                if k.startswith("G:")
            ]
            self.assertEqual(len(rows), 4)
            self.assertEqual([r["id"] for r in rows if r["bounds"]], ["ok"])

            # Only N has an in-range witness on this route and ZIP.
            db.execute("update streets set name_key='CTY K'")
            db.execute("insert into streets values ('Co Hwy K','CO HWY K')")
            db.execute(f"""copy (select '00001' geoid,'Co Hwy K' street,
                '[[0,0],[1,0]]' line, 14 a,10 b,'E' parity,* from (values
                ('ok','N','00000'), ('axis','W','00002'), ('zip','N','00002')
              ) r(id,prefix,zip)) to '{tmp}/grid/test.parquet' (format parquet)""")
            opts["GRID_ROUTE_TRIAL"] = "1"
            sql = (
                Template(Path("models/grid.sql").read_text())
                .render(
                    config=lambda **kw: "",
                    ref=lambda name: name,
                    env_var=opts.get,
                    parcel_pairs=macro.parcel_pairs,
                )
                .replace(".cache/", tmp + "/")
            )
            result = db.execute(sql).fetchall()
            alias = [json.loads(v) for k, v in result if k.endswith(":CTY K")]
            self.assertEqual([r["id"] for r in alias], ["ok"])
            self.assertEqual(alias[0]["street"], "Co Hwy K")
            self.assertEqual(len(alias[0]["bounds"]), 1)
            self.assertEqual(sum(k.endswith(":CO HWY K") for k, v in result), 3)

            opts["GRID_NEIGHBOR_TRIAL"] = "1"
            db.execute(f"""copy (select '00001' geoid,'X' street,0.0 lat,'N' axis,'00000' zip,*
              from (values ('a',10,0.0),('b',14,0.001),('c',28,0.002))
              p(id,n,lng)) to '{tmp}/support.parquet' (format parquet)""")
            db.execute(f"""copy (select '00001' geoid,'Co Hwy K' street,
                '[[0,0],[1,0]]' line, 50 a,2 b,'E' parity,'edge' id,'N' prefix,'00000' zip)
                to '{tmp}/grid/test.parquet' (format parquet)""")
            sql = (
                Template(Path("models/grid.sql").read_text())
                .render(
                    config=lambda **kw: "",
                    ref=lambda name: name,
                    env_var=opts.get,
                    parcel_pairs=macro.parcel_pairs,
                )
                .replace(".cache/", tmp + "/")
            )
            (row,) = [
                json.loads(v)
                for k, v in db.execute(sql).fetchall()
                if k.endswith(":CTY K")
            ]

            def adjacent(n):
                return [
                    (p["first_id"], p["last_id"])
                    for p in row["bounds"]
                    if p["neighbor"] and p["lo"] < n < p["hi"]
                ]

            self.assertEqual(adjacent(6), [("a", "b")])
            self.assertEqual(adjacent(5), [])
            self.assertEqual(adjacent(18), [("a", "b")])
            self.assertEqual(adjacent(19), [])
            self.assertEqual(adjacent(20), [])
            self.assertEqual(adjacent(30), [("b", "c")])
            self.assertFalse(row["bounds"][0]["neighbor"])


if __name__ == "__main__":
    unittest.main()
