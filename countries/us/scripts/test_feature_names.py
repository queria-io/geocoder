"""Exercise the dbt road alias join on synthetic street sides."""

import json
import tempfile
import unittest
from pathlib import Path

import duckdb
import jinja2


class FeatureNamesTest(unittest.TestCase):
    def test_range_parity_zip_and_occupied_keys(self):
        root = Path(__file__).resolve().parents[1]
        text = "\n".join(
            (root / name).read_text()
            for name in (
                "macros/normalize.sql",
                "macros/tiger_names.sql",
                "models/addresses.sql",
            )
        )
        query = jinja2.Template(text).render(env_var={"TIGER_NAMES": "1"}.get, ref=str)
        with (
            tempfile.TemporaryDirectory() as tmp,
            duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db,
        ):
            names = Path(tmp) / "names.csv"
            # The first quoted comma can occur after the CSV detection sample.
            names.write_text(
                "geoid,tlid,linearid,street\n"
                + "00001,99,N,C\n" * 25000
                + '00001,12,L,"A,B"\n'
            )
            query = (
                query.replace("'.cache/points.parquet'", "sites")
                .replace("'.cache/roads.parquet'", "roads")
                .replace(".cache/names.csv", names.as_posix())
            )
            db.execute("""
            create table streets as select * from (values
              ('A','A'),('A,B','A-B'),('A B','A B')) t(street,name_key);
            create table roads as select 'A' street,'12L' id,'00000' zip,10 a,1 b,
              'E' parity,'[]' line,'00001' geoid;
            create table sites as select *,null city,null postal,null urb,null county,0 lng,
              'provider' provider,'Structure - Rooftop' placement,null lifecycle
            from (values ('a','2','A','00000',1),('b','3','A','00000',2),
              ('c','12','A','00000',3),('d','4','A','00001',4),
              ('e','6','A','00000',5),('f','6','A B','00000',6),
              ('g','8','A','00000',7),('h','8','A','00000',8))
              t(id,house,street,zip,lat)
            """)
            rows = [(k, json.loads(v)) for k, v in db.execute(query).fetchall()]
            aliases = [(k, v["id"]) for k, v in rows if "|TIGER" in v["id"]]
            self.assertEqual(aliases, [("P:2 A B", "a|TIGER2026:00001:12L:L")])
            self.assertEqual(len(rows), 10)
