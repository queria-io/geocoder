"""Attribute distant answers on literal test keys only. No changes to ranking."""

from pathlib import Path

import duckdb

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
db.execute(Path("models/entries.sql").read_text().split(";")[0])
print(
    db.sql("""
with labels as (
select ordinality i, postal_code z, street, fold(street) road, latitude y, longitude x,
'h/'||road||'/'||lower(house_number) k,
(row_number() over(partition by postal_code order by ordinality)-1)//25 grp
from read_json_auto('.cache/geofa-test.json') with ordinality
), sites as (
select i,z,grp,road,(v->>2) p, street=(v->>0) literal, (v->>9)::int n,(v->>8)::int src,
(v->>6)::double lat,(v->>7)::double lon,
round(6371000*sqrt(pow(radians(lat-y),2)+pow(radians(lon-x)*cos(radians((y+lat)/2)),2))) d
from labels left join '.cache/entries.parquet' using(k)
), evidence as (
select i,z,grp,road,count(distinct p) codes,bool_or(p=z) supported
from sites group by i,z,grp,road
), batches as (
select z,grp,count(*) size,count(*) filter(codes>0) observed,
count(distinct road) filter(codes=1) anchors,
bool_or(codes>0 and not supported) conflict
from evidence group by z,grp
), common as (
select z,grp,p from sites join batches using(z,grp)
where p is not null and observed>=2 and (size=observed or anchors>=2)
group by z,grp,p,observed having count(distinct i)=observed
qualify count(*) over(partition by z,grp)=1
), ranked as (
select sites.*,case when common.p is not null then 'inferred'
when conflict then 'conflict in batch'
when observed<size then 'missing key, insufficient evidence'
else 'ambiguous or singleton' end reason
from sites join batches using(z,grp) left join common using(z,grp)
where sites.p is not null and (common.p is null or common.p=sites.p)
qualify row_number() over(partition by i order by literal desc,n desc,src)=1
)
select reason,count(*),sum(d>1000),sum(d>1000 and not supported)
from ranked join evidence using(i,z,grp) group by reason order by reason
""").fetchall()
)
