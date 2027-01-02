"""Audit shared but incorrect literal postcode intersections without emitting addresses."""

from pathlib import Path

import duckdb

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
db.execute(Path("models/entries.sql").read_text().split(";")[0])
db.execute("""
create table batch as
with labels as (
 select ordinality as id,postal_code zip,
 'h/'||fold(street)||'/'||lower(house_number) k
 from read_json_auto('.cache/geofa-test.json') with ordinality
), grouped as (
 select *, (row_number() over(partition by zip order by id)-1)//25 as grp from labels
)
select *,count(*) over(partition by zip,grp) as n from grouped;
create table candidates as
select distinct zip,grp,id,n,v->>2 predicted
from batch join '.cache/entries.parquet' using (k) where n>1;
create table inferred as
select zip,grp,n,predicted from candidates group by zip,grp,n,predicted having count(*)=n
qualify count(*) over(partition by zip,grp)=1;
""")
print(
    "batch size, inferred rows, wrong code rows, wrong rows lacking the labelled postcode"
)
print(
    db.sql("""
select n, count(*), sum(zip<>predicted),sum(zip<>predicted and not supported)
from (select zip,grp,n,id,i.predicted,bool_or(c.predicted=zip) supported
from inferred i join candidates c using(zip,grp,n) group by all)
group by n having sum(zip<>predicted)>0
""").fetchall()
)
