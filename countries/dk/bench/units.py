"""Paired register controls. Split on the full folded street, across all towns."""

import hashlib
import json
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
db.execute(Path("models/entries.sql").read_text().split(";")[0])
rows = db.sql("""
with source as (
 select street,house_number,postal_code,local_government_code,region,latitude,longitude,
 unit,street||' '||house_number base,fold(street) road,md5('unit4/'||source_row) draw,
 if(left(md5('unit4/'||fold(street)),1)<'8','dev','test') panel
 from '.cache/addresses.parquet' join '.cache/municipalities.parquet' using(source_row)
 where local_government_code is not null and regexp_full_match(unit,'(st|kl|[0-9]{1,2})( (tv|th|mf|[0-9]{1,4}))?')
), sites as (
 select * from source qualify row_number() over(partition by road,house_number,postal_code order by draw)=1
)
select * exclude(road,draw) from sites
qualify row_number() over(partition by panel,local_government_code order by draw)<=40
order by panel,local_government_code,draw
""")
names = [x[0] for x in rows.description]
panels = {"dev": [], "test": []}
for row in rows.fetchall():
    r = dict(zip(names, row))
    floor, _, door = r.pop("unit").partition(" ")
    base = r.pop("base")
    target = panels[r.pop("panel")]
    for pattern, address in [
        ("bare", base),
        ("unit", base + ", " + floor + "." + (" " + door if door else "")),
        ("invalid", base + ", 99. 9999"),
    ]:
        target.append(dict(r, pattern=pattern, address=address, source="dar"))
for key, panel in panels.items():
    raw = json.dumps(panel, ensure_ascii=False).encode()
    Path(f".cache/units-{key}.json").write_bytes(raw)
    print(
        key,
        len(panel) // 3,
        len({r["local_government_code"] for r in panel}),
        hashlib.sha256(raw).hexdigest(),
    )
