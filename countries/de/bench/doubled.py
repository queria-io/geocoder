"""Controlled spelling trials. Keep individual queries local and separate from surveys."""

import hashlib
import json
import re
from collections import Counter
from pathlib import Path

import duckdb

cache = Path(".cache")
db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.execute(Path("models/entries.sql").read_text().split("create macro cell")[0])
db.execute(
    "create table trial(state varchar, city varchar, plz varchar, lat double, lon double, variant varchar, collision boolean)"
)
labels = db.sql(
    "select state, norm(locality), plz, lat, lon from '.cache/DE.parquet'"
).fetchall()
existing = {row[1] for row in labels}
groups = {}
for st, city, z, lat, lon in labels:
    if not 7 <= len(city) <= 8 or city == "hannover":
        continue
    for match in re.finditer(r"([a-z])\1", city):
        i = match.start()
        short = city[:i] + city[i + 1 :]
        groups.setdefault((st, z, short), set()).add(city)
        db.execute(
            "insert into trial values (?,?,?,?,?,?,?)",
            [st, city, z, lat, lon, short, short in existing],
        )
print(
    "national",
    db.sql(
        "select collision,count(*) from trial group by collision order by collision"
    ).fetchall(),
    "multi",
    sum(len(c) > 1 for c in groups.values()),
)
results = []
for state in ["BB", "BW", "HE", "NI", "NW", "RP", "SN", "TH"]:
    db.read_parquet(str(cache / (state + ".parquet"))).create_view(
        "points", replace=True
    )
    records = db.sql(
        """with homes as (
        select oid, street,house||coalesce(suffix,'') as number,lat,lon,plz,
        norm(case when state='NI' then regexp_replace(municipality,
        ', (Stadt|Flecken|Landeshauptstadt|Hansestadt|Klosterflecken|Nordseebad|Inselgemeinde)$','')
        else municipality end) as key from points
        where quality in ('A','G','P') and municipality is not null)
        select t.state,t.city,t.plz,t.variant,t.collision,h.oid,h.street,h.number
        from homes h join trial t on h.key=t.city
        where t.state=? and (h.plz=t.plz or h.plz is null)
        and ((h.lat-t.lat)*111320)^2+((h.lon-t.lon)*70000)^2<10000^2
        qualify row_number() over(partition by t.city order by md5('double1:'||h.oid),h.oid,t.plz,t.variant)=1
        order by t.city""",
        params=[state],
    )
    results.extend(
        [dict(zip(records.columns, row, strict=True)) for row in records.fetchall()]
    )
assert results
out = cache / "doubled.json"
out.write_text(json.dumps(results, ensure_ascii=False))
print(
    len(results),
    Counter(r["state"] for r in results),
    Counter(r["collision"] for r in results),
    hashlib.sha256(out.read_bytes()).hexdigest(),
)
