"""Test alternate parcel keys without loading actual addresses."""

from pathlib import Path
import unittest

import duckdb
from jinja2 import Environment


class ParcelKeys(unittest.TestCase):
    def test_zip_direction_and_collisions(self):
        source = Path(__file__).resolve().parents[1] / "macros/parcel_keys.sql"
        env = Environment()
        env.globals["ref"] = lambda name: name
        env.globals["env_var"] = lambda name, default: default
        sql = env.from_string(source.read_text()).module.parcel_keys()
        with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
            db.execute("""
                create table streets as select street,street name_key from
                (values ('A B RD'),('AB RD'),('W A B RD'),('E A B RD')) t(street);
                create table roads as select street,'00000' zip from streets;
                create table test as
                select id, house, street, zip, placement, 'source' provider from (values
                  ('LOCAL:a','1W','A B RD','00000','Parcel center'),
                  ('LOCAL:b','2W','A B RD','00000','Parcel center'),
                  ('LOCAL:c','2E','A B RD','00000','Parcel center'),
                  ('LOCAL:d','3W','A B RD','00001','Parcel center'),
                  ('LOCAL:e','4W','A B RD','00000','Site address'),
                  ('LOCAL:f','2','W A B RD','00000','Site address')
                ) t(id,house,street,zip,placement)
            """)
            result = db.execute(
                "with locations as (select * from test) "
                + sql.replace("'.cache/roads.parquet'", "roads")
                + " select house,street,id from alternate order by house,street"
            ).fetchall()
            self.assertEqual(
                result,
                [
                    ("1", "AB RD", "LOCAL:a"),
                    ("1", "W A B RD", "LOCAL:a"),
                    ("2", "E A B RD", "LOCAL:c"),
                ],
            )
            env.globals["env_var"] = lambda name, default: "1"
            db.execute("delete from roads where street='W A B RD'")
            sql = env.from_string(source.read_text()).module.parcel_keys()
            result = db.execute(
                "with locations as (select * from test) "
                + sql.replace("'.cache/roads.parquet'", "roads")
                + " select id,provider from alternate where street='W A B RD' order by id"
            ).fetchall()
            self.assertEqual(
                result,
                [
                    (k, "source (compass moved from number)")
                    for k in ["LOCAL:a", "LOCAL:d"]
                ],
            )
