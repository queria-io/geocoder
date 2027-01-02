import json
from pathlib import Path

import duckdb

db = duckdb.connect(config={"memory_limit": "1GB", "threads": 1})
db.read_parquet(
    [
        ".cache/" + s + ".parquet"
        for s in json.loads(Path("sources.json").read_text())
        if s != "DE"
    ]
).create_view("points")
print(
    db.sql(
        r"""select state, count(*), count(distinct street) from points where regexp_matches(street,'\s+(nr\.?|hausnummer)$','i') group by state order by state"""
    ).fetchall()
)
rows = db.sql(
    r"""select street,house||coalesce(suffix,'') as number,coalesce(municipality,locality) as municipality,plz,state,oid,lat,lon from points where regexp_matches(street,'\s+(nr\.?|hausnummer)$','i') and quality in ('A','B','G','P') order by state,oid"""
)
sample = [dict(zip(rows.columns, row)) for row in rows.fetchall()]
Path(".cache/marker-names.json").write_text(json.dumps(sample))
print(len(sample))
