"""Build disjoint, bare address lists. Never include a town or code in the query."""

import hashlib
import json
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
rows = db.sql("""
with used as (
select distinct street,postal_code from read_json_auto(['.cache/dev.json','.cache/check.json',
'.cache/dk2-train.json','.cache/dk2-test.json'],union_by_name=true)),
eligible as (
select street,house_number,postal_code,local_government_code,region,latitude,longitude,
street||' '||house_number address, 'bare' as pattern, 'dar' as source,
if(left(md5('lists3/'||postal_code||'/'||street),1)<'8','dev','test') as panel,
md5('lists3/'||source_row) as draw
from '.cache/addresses.parquet' join '.cache/municipalities.parquet' using(source_row)
anti join used using(street,postal_code)
where local_government_code is not null and source_row%5=2
), unique_sites as (
select * from eligible qualify row_number() over(partition by street,postal_code,house_number order by draw)=1
)
select * exclude(draw) from unique_sites qualify row_number() over(partition by panel,local_government_code order by draw)<=25
order by panel,local_government_code,draw
""")
names = [c[0] for c in rows.description]
parts = {"dev": [], "test": []}
for item in rows.fetchall():
    row = dict(zip(names, item))
    parts[row.pop("panel")].append(row)
for name, part in parts.items():
    raw = json.dumps(part, ensure_ascii=False).encode()
    Path(f".cache/lists-{name}.json").write_bytes(raw)
    print(
        name,
        len(part),
        len({x["local_government_code"] for x in part}),
        hashlib.sha256(raw).hexdigest(),
    )
