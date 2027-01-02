"""Draw fresh DAR matching controls, excluding all prior sampled postal streets."""

import hashlib
import json
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
rows = db.sql("""
with old as (
 select distinct street,postal_code from read_json_auto(['.cache/dev.json','.cache/check.json'])
), eligible as (
 select source_row, street,house_number,postal_code,postal_town,latitude,longitude,
 local_government_code,region,unit, district,
 if(left(md5('dk2/'||postal_code||'/'||street),1) in ('0','1','2','3'),'test','train') as panel
 from '.cache/addresses.parquet' join '.cache/municipalities.parquet' using(source_row)
 anti join old using(street,postal_code)
 where local_government_code is not null and source_row%13=1
)
select * from eligible qualify row_number() over(partition by panel,local_government_code order by md5('dk2/'||source_row))<=50 order by source_row
""")
names = [x[0] for x in rows.description]
panels = {"train": [], "test": []}
for record in rows.fetchall():
    r = dict(zip(names, record))
    base = r["street"] + " " + r["house_number"]
    full = ", ".join(
        filter(
            None,
            [base, r["unit"], r["district"], r["postal_code"] + " " + r["postal_town"]],
        )
    )
    for pattern, address in [("bare", base), ("standard", full)]:
        panels[r["panel"]].append(
            dict(r, pattern=pattern, address=address, source="dar")
        )
for name, panel in panels.items():
    raw = json.dumps(panel, ensure_ascii=False).encode()
    Path(f".cache/dk2-{name}.json").write_bytes(raw)
    print(name, len(panel), hashlib.sha256(raw).hexdigest())
