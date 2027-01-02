"""Verify masked street exclusion and locality identities after prediction."""

import json
from collections import Counter
from pathlib import Path

import duckdb
from score import distance

root = Path(".cache")
(ready,) = root.glob("*/READY")


def load(name):
    return json.loads((root / f"{name}.json").read_text())


db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.sql(Path("models/norm.sql").read_text())
db.sql(f"""create temp table targets as
    select id_porpk, id_pob, norm(nombre_via) street
    from '{ready.parent}/*/*.parquet' where id_porpk in
    (select split_part(id,'/',1) from '.cache/locality.json')""")
counts = Counter()
seen = []
for panel in ("locality-gaps", "locality-blind"):
    for a, m, old, row in zip(
        load("locality"),
        load("locality-gaps-m"),
        load("locality-gaps-plain"),
        load(panel + "-output"),
        strict=True,
    ):
        assert a["id"] == m["id"] == old["id"] == row["id"]
        if not row["results"]:
            continue
        r = row["results"][0]
        if r["coordinates_level"] != "locality_extent":
            continue
        assert r["match_level"] == "locality" and r["codes"]["ine_mun"] == a["ine_mun"]
        assert a["id"].split("/")[0] not in r["source"]["extent_ids"]
        seen.append(
            (a["id"].split("/")[0], r["codes"]["id_pob"], *r["source"]["extent_ids"])
        )
        scopes = [panel]
        if panel == "locality-gaps":
            assert not m["results"]
            if old["results"]:
                scopes.append("previously_lost")
        for scope in scopes:
            counts[scope] += 1
            d = distance(a, r)
            counts[scope + "_within100"] += d <= 100
            counts[scope + "_over1000"] += d > 1000
db.execute(
    "create table checks(target varchar,place varchar,s varchar,n varchar,w varchar,e varchar)"
)
db.executemany("insert into checks values (?,?,?,?,?,?)", seen)
db.sql(f"""create temp table evidence as
    select id_porpk, id_pob, norm(nombre_via) street from '{ready.parent}/*/*.parquet'
    where id_porpk in (select unnest([s,n,w,e]) from checks)""")
n, bad = (
    db.sql("""select count(*), count(*) filter (t.id_pob is distinct from place or p.id_pob is distinct from place or t.street=p.street)
    from (select target,place,unnest([s,n,w,e]) endpoint from checks) c
    join targets t on target=t.id_porpk join evidence p on endpoint=p.id_porpk""").fetchall()[
        0
    ]
)
assert n == 4 * len(seen)
counts["endpoint_mismatches"] = bad
print(json.dumps(counts, indent=2))
assert bad == 0
