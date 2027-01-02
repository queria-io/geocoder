"""Separate states before ordering. Keep addresses and individual outcomes local."""

import hashlib
import json
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
for split, state in [("dev", "BW"), ("check", "BE"), ("bb", "BB")]:
    data = db.sql(f"""select oid, street, house||coalesce(suffix,'') as number, municipality, plz, lat, lon, state {", locality" if state == "BB" else ""}
        from '.cache/{state}.parquet' where quality='A' and street is not null
        order by md5('de-v1:'||oid), oid limit 20000""")
    rows = [dict(zip(data.columns, r)) for r in data.fetchall()]
    path = Path(".cache", split + ".json")
    path.write_text(json.dumps(rows, ensure_ascii=False))
    print(split, len(rows), hashlib.sha256(path.read_bytes()).hexdigest())
