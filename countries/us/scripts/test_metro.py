"""Offline tests of the actual dbt parcel selection using synthetic keys."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import duckdb
import jinja2
import metro


class MetroTest(unittest.TestCase):
    def test_missing_or_changed_release(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "test.parquet"
            p.write_bytes(b"fixture")
            roads = [Path(c) for c in metro.LAYERS]
            p.with_suffix(".json").write_text(
                json.dumps(
                    {
                        "archive": metro.SHA,
                        "url": metro.URL,
                        "rows": metro.EXPECTED,
                        "sha256": metro.digest(p),
                    }
                )
            )
            with patch.object(metro, "DEST", p):
                self.assertEqual(metro.verified(roads), p)
                with self.assertRaises(ValueError):
                    metro.verified(roads[:-1])
                p.write_bytes(b"changed")
                with self.assertRaises(ValueError):
                    metro.verified(roads)

    def test_unique_normalized_gap(self):
        self.check_gap({"MN_PARCELS": "1"}, "METRO:")

    def test_wisconsin_gap(self):
        self.check_gap({"LOCAL_SITES": "wi12-55123"}, "LOCAL:wi12-55123:1200:")

    def check_gap(self, env, prefix):
        root = Path(__file__).resolve().parents[1]
        text = (root / "macros/normalize.sql").read_text() + (
            root / "models/addresses.sql"
        ).read_text()
        query = jinja2.Template(text).render(env_var=env.get, ref=str)
        with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
            db.execute(
                """create table streets as select * from (values ('A.','A'),('A','A')) t(street,name_key);
            create table roads(street varchar,id varchar,zip varchar,a int,b int,parity varchar,line varchar,geoid varchar);
            create table sites as select *, '00000' zip, null city,null postal,null urb,null county,0 lng,
                'provider' provider,'Parcel center' placement,null lifecycle
            from (values ('NAD','1','A',1),('METRO:1','1','A.',2),
            ('METRO:2','2','A',3),('METRO:3','2','A.',4),('METRO:4','3','A',5),
            ('METRO:5','1','A',1)) t(id,house,street,lat)""".replace("METRO:", prefix)
            )
            rows = db.execute(
                query.replace("'.cache/points.parquet'", "sites").replace(
                    "'.cache/roads.parquet'", "roads"
                )
            ).fetchall()
            hits = {json.loads(v)["id"]: json.loads(v)["pointLevel"] for k, v in rows}
            self.assertEqual(hits, {"NAD": None, prefix + "4": "parcel"})
