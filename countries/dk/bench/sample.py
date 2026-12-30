"""Deterministic matching panels. No independent labels are generated here."""

import hashlib
import json
from pathlib import Path

import duckdb

db = duckdb.connect(config={"memory_limit": "5GB", "threads": 4})
rows = db.sql("""
with pool as (
select source_row, street, house_number, unit, district, postal_code, postal_town,
latitude, longitude, local_government_code,region,
md5('dk1/'||postal_code||'/'||street) as block
from '.cache/addresses.parquet' join '.cache/municipalities.parquet' using(source_row)
where source_row % 29=0 and local_government_code is not null),
ranked as (
select *, if(left(block,1) in ('0','1','2','3'),'check','dev') as panel,
row_number() over(partition by block,house_number order by source_row) as pick
from pool)
select * exclude(pick,block) from ranked where pick=1
qualify row_number() over(partition by panel,local_government_code
order by md5('dk1/'||source_row)) <= 30 order by source_row
""")
names = [x[0] for x in rows.description]
panels = {"dev": [], "check": []}
for record in rows.fetchall():
    r = dict(zip(names, record))
    base = r["street"] + " " + r["house_number"]
    end = r["postal_code"] + " " + r["postal_town"]
    full = ", ".join(x for x in (base, r["unit"], r["district"], end) if x)
    for pattern, address in {
        "standard": full,
        "bare": base,
        "town": base + ", " + r["postal_town"],
        "ascii": full.lower()
        .replace("æ", "ae")
        .replace("ø", "oe")
        .replace("å", "aa")
        .replace("é", "e"),
        "compact": base.replace(" ", "") + " DK-" + end,
        "wrong_postcode": base + ", 0000 " + r["postal_town"],
    }.items():
        panels[r["panel"]].append(
            dict(r, pattern=pattern, address=address, source="dar")
        )
for panel, data in panels.items():
    raw = json.dumps(data, ensure_ascii=False).encode()
    Path(".cache/" + panel + ".json").write_bytes(raw)
    print(panel, len(data), hashlib.sha256(raw).hexdigest())
