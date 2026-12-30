"""Check that the dbt projection and Worker agree on the payload contract."""

from pathlib import Path
import json
import subprocess
import unittest

import duckdb
from jinja2 import Environment


class Payload(unittest.TestCase):
    def test_projection(self):
        root = Path(__file__).resolve().parents[1]
        template = Environment().from_string((root / "models/entries.sql").read_text())
        points = dict(
            kind="address", id="fixture", house="1600", street="Pennsylvania Ave NW",
            zip="20500", city="Washington", postal=None, urb=None, county="DC",
            lat=38.8977, lng=-77.0365, provider="agency", placement="entrance",
            areaCity="Washington", pointLevel="parcel", pointSource="source",
        )
        side = dict(
            kind="range", id="side", street="Test", zip="00123", a=8, b=2,
            parity="E", line=[[-77, 38], [-77, 39]], geoid="00001",
            bounds=[{"lo": 2, "hi": 8}], roofs=None,
        )
        rows = {"P:1": points, "R:1": side, "M:1": {"kind": "street"}}
        with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
            db.execute("create table addresses (k varchar, v varchar)")
            db.executemany("insert into addresses values (?, ?)",
                           [(k, json.dumps(v)) for k, v in rows.items()])
            for mode in ("", "1"):
                sql = template.render(
                    config=lambda **kwargs: "", ref=lambda name: name,
                    env_var={"REGION": "WI", "COMPACT_ROWS": mode}.get,
                )
                result = dict(db.execute(sql).fetchall())
                self.assertEqual(result["P:1"].startswith("["), mode == "1")
                script = """
                    import { payload } from './src/payload.ts';
                    import { readFileSync } from 'node:fs';
                    const rows = JSON.parse(readFileSync(0, 'utf8'));
                    console.log(JSON.stringify(Object.fromEntries(
                      Object.entries(rows).map(([k, v]) => [k, payload(v)]))));
                """
                decoded = subprocess.check_output(
                    ["node_modules/.bin/tsx", "--eval", script], cwd=root,
                    input=json.dumps(result), text=True,
                )
                self.assertEqual(json.loads(decoded), rows)
