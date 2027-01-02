"""Create a private, street-disjoint road-only diagnostic for Namur."""

import hashlib, json, os
from pathlib import Path
import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "3GB"})
db.read_parquet(str(Path(os.environ["BE_DATA"]) / "wal.parquet")).create_view("raw")
for split, condition in [("dev", ">= '4'"), ("check", "< '4'")]:
    rows = db.execute(f"""
    select municipality_id m, street_id t,postcode z,streetname_fr s,house_number h,
    min(latitude) y,min(longitude) x
    from raw where status='current' and municipality_name_fr='Namur'
    and latitude between 49 and 52 and longitude between 2 and 7
    and regexp_full_match(house_number,'[1-9][0-9]*')
    and left(md5('be-roads-v1/'||street_id),1) {condition}
    group by all having count(distinct (latitude,longitude))=1
    order by m,t,z,s,h
    """).fetchall()
    data = [dict(m=m, t=t, z=z, s=s, h=h, y=y, x=x) for m, t, z, s, h, y, x in rows]
    path = Path(".cache") / f"roads-{split}.json"
    path.write_text(json.dumps(data, ensure_ascii=False))
    print(split, len(rows), hashlib.sha256(path.read_bytes()).hexdigest())
