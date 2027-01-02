"""Classify bare development batches before choosing an inference policy."""

from pathlib import Path

import duckdb

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
db.execute(Path("models/entries.sql").read_text().split(";")[0])
db.execute("""
create table labels as
select ordinality i, postal_code z, fold(street) road,
'h/'||road||'/'||lower(house_number) k,
(row_number() over(partition by postal_code order by ordinality)-1)//25 grp
from read_json_auto('.cache/geofa-dev.json') with ordinality;
create table evidence as
select i,z,grp,road,count(distinct v->>2) codes, min(v->>2) p,
coalesce(bool_or((v->>2)=z),false) supported
from labels left join '.cache/entries.parquet' using(k)
group by i,z,grp,road;
""")
print(
    "empty key, conflicting key, batches, rows, one-code batches with two distinct witness streets"
)
print(
    db.sql("""
with groups as (
select z,grp,count(*) n,bool_or(codes=0) empty_key,
bool_or(codes>0 and not supported) conflict,
count(distinct p) filter(codes=1)=1 and count(distinct road) filter(codes=1)>=2 as witnesses
from evidence group by z,grp)
select empty_key,conflict,count(*),sum(n),sum(witnesses) from groups
group by empty_key,conflict order by 1,2
""").fetchall()
)
