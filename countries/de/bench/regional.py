"""Indexed controls for the additional sources. Never use as independent truth."""

import hashlib
import json
from pathlib import Path

import duckdb

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
for state in ["NW", "NI", "HE", "RP", "MV", "HH", "SN", "TH", "BY"]:
    batch = db.sql(f"""select oid,street,house||coalesce(suffix,'') as number,
        coalesce(municipality,locality) as municipality, plz,lat,lon,state
        from '.cache/{state}.parquet' where quality in ('A','G','P')
        order by md5('de-control2:'||oid),oid limit 500""")
    data = [dict(zip(batch.columns, row)) for row in batch.fetchall()]
    p = Path(".cache", state + "-control.json")
    p.write_text(json.dumps(data, ensure_ascii=False))
    print(state, len(data), hashlib.sha256(p.read_bytes()).hexdigest())
