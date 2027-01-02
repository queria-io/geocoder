"""Verify that alternate keys cannot overwrite a literal number."""

import sys
import unittest
from pathlib import Path

import duckdb

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from site_aliases import augment


class AlternateKeys(unittest.TestCase):
    def test_collisions(self):
        with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
            db.execute("""create table points as
        select id,house,'test' street, '00000' zip,'TOWN' city,null::varchar postal,'Parcel center' placement,'source' provider
        from (values ('LOCAL:a','1N'),('LOCAL:b','2W'),('LOCAL:c','2S'),('LOCAL:d','3E'),('original','3'),('LOCAL:e','4A')) t(id,house)""")
            augment(db, [("00000", "CITY")])
            self.assertEqual(
                db.execute("select house from augmented order by house").fetchall(),
                [(v,) for v in ["1", "1N", "2S", "2W", "3", "3E", "4A"]],
            )
            self.assertEqual(
                db.execute(
                    "select city,postal from augmented where house='1'"
                ).fetchone(),
                ("TOWN", "CITY"),
            )
            self.assertIsNone(
                db.execute("select postal from augmented where house='3'").fetchone()[0]
            )

    def test_competing_city_labels(self):
        with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
            db.execute("""create table points as select 'LOCAL:test' id,'42' house,'test' street,'00000' zip,'TOWN' city,
                  null::varchar postal,'Parcel center' placement,'source' provider""")
            augment(db, [("00000", "A"), ("00000", "B")])
            self.assertEqual(
                db.execute("select postal,provider from augmented").fetchall(),
                [(None, "source")],
            )

    def test_town_rows_keep_zip_unknown(self):
        from site_aliases import town_sites

        with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
            db.execute("""create table points as
              select 'LOCAL:1' id,'1' house,'TEST' street,'COUNTY' county,'TOWN' city,
              null::varchar postal,'00000' zip,0.0 lng,0.0 lat,'Parcel center' placement,'source' provider""")
            augment(db, [("00000", "CITY")])
            town_sites(
                db,
                [
                    (
                        "LOCAL:" + n,
                        n,
                        "TEST",
                        "COUNTY",
                        "TOWN",
                        "",
                        0,
                        0,
                        "Parcel center",
                        "source",
                    )
                    for n in ["1", "2", "3", "3"]
                ],
            )
            self.assertEqual(
                db.execute(
                    "select house,postal from augmented where zip is null"
                ).fetchall(),
                [("2", "CITY")],
            )
