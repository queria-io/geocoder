"""Use the official GSearch house-number SQL locally, with fixed filters."""

import json
import os
import sys
from collections import Counter
from pathlib import Path
from time import monotonic

import psycopg

if (
    not os.environ.get("PGHOST", "").startswith("/")
    or os.environ.get("PGDATABASE") != "dk_gsearch"
):
    raise SystemExit("Use the local comparison cluster only")
sql = """
select vejnavn,husnummertekst,kommunekode,postnummer,
       st_y(st_geometryn(geometri,1)),st_x(st_geometryn(geometri,1))
from api.husnummer(%s,'1=1',0,5,4326)
"""
with psycopg.connect(autocommit=True) as pg:
    pg.execute("set statement_timeout='30s'")
    pg.execute("set default_transaction_read_only=on")
    for panel in sys.argv[1:]:
        rows = json.loads(Path(f".cache/{panel}.json").read_text())
        started = monotonic()
        errors = Counter()
        out = Path(f".cache/gsearch-{panel}.json")
        answers = []
        for i, r in enumerate(rows):
            try:
                raw = pg.execute(sql, (r["address"],)).fetchall()
            except psycopg.errors.QueryCanceled:
                errors["timeout"] += 1
                raw = []
            except (
                psycopg.errors.SyntaxError,
                psycopg.errors.InvalidTextRepresentation,
            ) as exc:
                errors[exc.sqlstate] += 1
                raw = []
            answers.append(
                [
                    {
                        "street": street,
                        "house_number": num,
                        "latitude": lat,
                        "longitude": lon,
                        "codes": {
                            "postal_code": postcode,
                            "local_government_code": code,
                        },
                        "match_level": "house_number",
                        "coordinates_level": "address_point",
                    }
                    for street, num, code, postcode, lat, lon in raw
                ]
            )
            if (i + 1) % 100 == 0 or i == 9:
                print(
                    panel,
                    i + 1,
                    round(monotonic() - started, 2),
                    dict(errors),
                    flush=True,
                )
        out.write_text(json.dumps(answers))
        print(
            "done",
            panel,
            len(rows),
            round(monotonic() - started, 2),
            dict(errors),
            flush=True,
        )
