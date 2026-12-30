"""Check municipal record provenance against SDB input for both directions."""

import os
from pathlib import Path
import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "3GB"})
db.read_parquet(
    str(Path(os.environ["VERVIERS_DATA"]) / "adresses.parquet")
).create_view("city")
db.read_parquet(str(Path(os.environ["BE_DATA"]) / "wal.parquet")).create_view("raw")
result = db.execute("""
with receipts as (
 select left(k,1) kind, unnest(from_json(v,'[{"h":"VARCHAR","a":"VARCHAR","y":"INTEGER","x":"INTEGER"}]')) p
 from '.cache/entries.parquet'
 where left(k,1) in ('p','g') and contains(v,'verviers:')
), sites as (
 select * from receipts where starts_with(p.a,'verviers:')
)
select kind,count(*),count(distinct p.a), countif(
 round(split_part(geo_point_2d,',',1)::double*100000)=p.y
 and round(split_part(geo_point_2d,',',2)::double*100000)=p.x
 and code_posta=postcode and p.h=house_number
 and lower(trim(nfc_normalize(adresse)))=lower(trim(nfc_normalize(streetname_fr||' '||house_number)))
 ) valid
 from sites left join city on split_part(p.a,':',2)::bigint=source_row and split_part(p.a,':',3)=source_sha256
 left join raw on split_part(p.a,':',4)=address_id group by kind order by kind
""").fetchall()
print(result)
if len(result) != 2 or len({x for _, *counts in result for x in counts}) != 1:
    raise ValueError("Inconsistent municipal provenance")
