"""Check short forms using synthetic keys without coordinates."""

import json
import unittest
from pathlib import Path

import duckdb
import jinja2


class ShortForms(unittest.TestCase):
    def test_distinct_keys(self):
        macro = Path(__file__).resolve().parents[1] / "macros/eas_aliases.sql"
        sql = jinja2.Template(macro.read_text()).module.eas_aliases()
        with duckdb.connect(config={"threads": 1, "memory_limit": "256MB"}) as db:
            db.execute("create temporary table points(k varchar,v varchar)")
            keys = [
                "A AVE W",
                "A AVE E",
                "B ST N",
                "B ST",
                "C PARK",
                "D DR E",
                "E BLVD S",
                "F PARK",
                "F PARK",
                "G N",
            ]
            values = [
                json.dumps({"id": ("OTHER:" if i == 6 else "LOCAL:sf-eas:") + str(i)})
                for i in range(len(keys))
            ]
            db.executemany("insert into points values (?,?)", list(zip(keys, values)))
            self.assertEqual(
                sorted((k, json.loads(v)) for k, v in db.execute(sql).fetchall()),
                [("C PK", dict(json.loads(values[4]), requiresLocality=True)),
                 ("D DR", dict(json.loads(values[5]), requiresLocality=True))],
            )
