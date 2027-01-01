"""Exercise the isolated site supplement with abstract number sequences."""

import json
import unittest
from pathlib import Path

import duckdb
import jinja2


class SiteIntervals(unittest.TestCase):
    def setUp(self):
        db = self.db = duckdb.connect(config={"threads": 1, "memory_limit": "256MB"})
        self.addCleanup(db.close)
        db.execute("""
          create table streets as select 'X' street,'X' name_key;
          create table points as select id,house,'X' street,'00000' zip,
            0.0::double lat,x::double lng,'Site address' placement,'ACTIVE' lifecycle,
            'area' city,'source' provider,'00001' geoid
            from (values ('LOCAL:a','10',0),('LOCAL:b','18',0.004)) t(id,house,x);
          create table roads as select '1L' id,'00001' geoid,'X' street,'00000' zip,
              10 a,18 b,'E' parity,'[[0,0],[0.005,0]]' line
        """)
        root = Path(__file__).resolve().parents[1] / "bench/gaps"
        for name in ["intervals", "sites"]:
            sql = jinja2.Template((root / f"{name}.sql").read_text()).render(
                config=lambda **_: "", ref=str, var=lambda *args: True
            )
            db.execute(
                f"create view {name} as "
                + sql.replace("'.cache/points.parquet'", "points").replace(
                    "'.cache/roads.parquet'", "roads"
                )
            )

    def pairs(self):
        rows = [
            json.loads(v) for (v,) in self.db.execute("select v from sites").fetchall()
        ]
        self.assertEqual(
            [r["id"] for r in rows if not r["id"].startswith("PAIR|")], ["1L"]
        )
        return [r for r in rows if r["id"].startswith("PAIR|")]

    def test_interior_only(self):
        (row,) = self.pairs()
        self.assertEqual((row["a"], row["b"], row["parity"]), (12, 16, "E"))
        self.assertEqual(row["line"], [[0.001, 0], [0.003, 0]])
        self.assertEqual(row["id"], "PAIR|LOCAL:a|LOCAL:b|SITE")
        self.assertEqual(row["provider"], "source")
        self.db.execute("update points set house='14' where id='LOCAL:b'")
        (row,) = self.pairs()
        self.assertEqual((row["a"], row["b"]), (12, 12))
        self.assertEqual(row["line"], [[0.002, 0], [0.002, 0]])

    def test_conflicts(self):
        for change in [
            "provider='other'",
            "geoid='00002'",
            "city='other'",
            "house='17'",
            "lng=2",
            "placement='Parcel center'",
            "zip='00001'",
        ]:
            with self.subTest(change=change):
                self.db.execute("begin")
                self.db.execute(f"update points set {change} where id='LOCAL:b'")
                self.assertFalse(self.pairs())
                self.db.execute("rollback")
        self.db.execute(
            "insert into points select * replace('LOCAL:c' as id) from points where house='10'"
        )
        self.assertFalse(self.pairs())
