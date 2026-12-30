"""Compare tie breaks on development rows with an exact key. No names in output."""

from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
db.execute(Path("models/entries.sql").read_text().split(";")[0])
db.execute("""
create table inputs as
select split_part(filename,'/',2) panel, row_number() over() id,
 'h/'||fold(street)||'/'||lower(house_number) k, latitude y, longitude x, street
from read_json_auto(['.cache/save-dev-bare.json','.cache/lists-dev.json','.cache/dk2-train.json'],
union_by_name=true,filename=true) where pattern<>'standard';
create table sites as
select street, postal_code, local_government_code, count(*) weight,
count(distinct house_number) entrances
from '.cache/addresses.parquet' join '.cache/municipalities.parquet' using(source_row) group by all;
create table candidates as
with exact as (
select panel,id, street=(v->>0) literal, v->>0 as name, v->>2 zip,v->>5 code,
(v->>9)::int registrations, (v->>8)::int source_row,
12742000*asin(sqrt(pow(sin(radians(y-(v->>6)::double)/2),2)+
cos(radians(y))*cos(radians((v->>6)::double))*pow(sin(radians(x-(v->>7)::double)/2),2))) d
from inputs join '.cache/entries.parquet' using(k)
), stats as (select *,sum(weight) over(partition by local_government_code) municipality from sites)
select * from exact left join stats on name=street and zip=postal_code and code=local_government_code
""")
for key in [
    "source_row asc",
    "weight desc",
    "entrances desc",
    "municipality desc",
    "weight asc",
]:
    print(
        key,
        db.sql(f"""
    with scored as (select *, row_number() over(partition by id order by literal desc,
    registrations desc,{key},source_row) r from candidates)
    select panel,count(*),sum(d<=100),sum(d>1000) from scored where r=1 group by panel order by panel
    """).fetchall(),
    )
