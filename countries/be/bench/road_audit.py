"""Check materialized ranges against immutable municipal and national records."""

import os
from pathlib import Path
import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "2GB"})
db.read_parquet(str(Path(os.environ["NAMUR_ROADS"]) / "voiries.parquet")).create_view(
    "roads"
)
db.read_parquet(str(Path(os.environ["BE_DATA"]) / "wal.parquet")).create_view(
    "registry"
)
db.execute("""
create temp table estimates as
select substring(k,2) id, unnest(from_json(v,
  '[{"a":"VARCHAR","h":"VARCHAR","source_row":"BIGINT","source_sha256":"VARCHAR","side":"VARCHAR","fallback":"BOOLEAN","y":"INTEGER","x":"INTEGER"}]')) e
from '.cache/entries.parquet' where starts_with(k,'r');
""")
counts = db.execute("""
with linked as (
select id,e,address_id,street_id,postcode,house_number,icar_ref,post_code,region_code,municipality_id,
(case e.side when 'left' then num_deb_gauche when 'right' then num_deb_droite end)::int lo,
(case e.side when 'left' then num_fin_gauche when 'right' then num_fin_droite end)::int hi
from estimates left join roads on e.source_row=source_row and e.source_sha256=source_sha256
left join registry on e.a=address_id
)
select count(*),count(distinct (id,e.h)), count(*) filter(
id=region_code||':'||municipality_id||':'||street_id||':'||postcode
and e.h=house_number and street_id=icar_ref and postcode=post_code
and e.h::int between least(lo,hi) and greatest(lo,hi)
and e.h::int%2=lo%2 and lo%2=hi%2
and e.y between 4900000 and 5200000 and e.x between 200000 and 700000),
count(*) filter(e.fallback)
from linked
""").fetchone()
print(dict(zip(("rows", "unique", "verified", "midpoints"), counts)))
if not counts[0] or len(set(counts[:3])) != 1:
    raise ValueError("Inconsistent road estimates")
