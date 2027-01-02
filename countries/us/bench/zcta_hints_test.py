import unittest
from unittest.mock import patch
import duckdb
import tempfile
import contextlib
import shapely
from types import SimpleNamespace
from scripts.zcta_hints import labels, stage


class Areas:
    def iterRecords(self, fields):
        return iter([SimpleNamespace(ZCTA5CE20=x) for x in ["00001", "00002"]])

    def shape(self, i, bbox):
        return shapely.box(i, 0, i + 2, 2)


class TestHints(unittest.TestCase):
    def test_interior_only(self):
        self.assertEqual(
            list(labels([("edge", 0, 0), ("inside", 0.5, 1)], Areas())),
            [("inside", "00001")],
        )

    def test_exclude_overlap_known_postal_and_conflicting_names(self):
        with (
            tempfile.TemporaryDirectory() as d,
            contextlib.chdir(d),
            duckdb.connect() as db,
        ):
            import os

            os.mkdir(".cache")
            db.execute("""create table names as select * from (values
             ('00001','A'),('00002','B'),('00002','C')) n(zip,name);
             create table augmented as select id,lng::double lng,1.0::double lat,'Parcel center' placement,zip,postal from
             (values ('a',0.5,null,null),('overlap',1.5,null,null),('occupied',0.5,null,'X'),
             ('known',0.5,'00001',null),('two',2.5,null,null)) p(id,lng,zip,postal)""")
            with patch(
                "scripts.zcta_hints.areas", return_value=contextlib.nullcontext(Areas())
            ):
                stage(db)
            self.assertEqual(
                db.execute("from '.cache/zcta_hints.parquet'").fetchall(),
                [("a", "00001", "A")],
            )
