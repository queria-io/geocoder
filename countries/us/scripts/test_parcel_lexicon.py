"""The parcel trial vocabulary must exclude held-out point sources."""

from pathlib import Path
import json
import unittest

import duckdb
from jinja2 import Template


class ParcelLexicon(unittest.TestCase):
    def test_only_staged_names(self):
        root = Path(__file__).resolve().parents[1]
        template = Template(
            (root / "macros/normalize.sql").read_text()
            + (root / "models/lexicon.sql").read_text()
        )
        env = {"WI_EDGES": "1", "HOLDOUT": "sites"}
        sql = template.render(config=lambda **kw: "", env_var=env.get)
        self.assertNotIn("points/st=", sql)
        self.assertNotIn("roads/*", sql)
        with duckdb.connect(config={"memory_limit": "256MB"}) as db:
            db.execute("""
                create view staged as select k, to_json({zip:z, street:s}) v from
                (values ('P:1 A','00001','A'), ('R:B','00001','B'),
                        ('R:A','00001','a'), ('P:2 C',null,'C'),
                        ('H:D','00001','D')) t(k,z,s)
            """)
            rows = db.execute(
                sql.replace("'.cache/entries.parquet'", "staged")
            ).fetchall()
            self.assertEqual(
                [(k, json.loads(v)) for k, v in rows],
                [("L:00001", {"parcelNames": ["A"]})],
            )
