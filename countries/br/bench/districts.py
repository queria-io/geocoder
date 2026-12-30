"""Build a retrieval challenge, never an independent accuracy benchmark."""

import duckdb

db = duckdb.connect(config={"memory_limit": "3GB", "threads": 2})
db.execute("""
copy (
with rows as (
select k,unnest(v::json[]) as r from '.cache/ipea/districts.parquet'
), names as (
select k,r,r->>0 as locality,
(r->>2)::double/1e6 as latitude,(r->>3)::double/1e6 as longitude,
(r->>6)::bigint as line
from rows
), eligible as (
select *,split_part(k,'|',1) as state
from names
qualify count(*) over(partition by k,locality)=1 and count(*) over(partition by k)>1
), sample as (
select * from eligible
qualify row_number() over(partition by k order by hash(line),line)=1
)
select k,locality,latitude,longitude,line,state from sample
qualify row_number() over(partition by state order by hash(k),k)<=100
order by state,k
) to '.cache/district-test.jsonl' (format json)
""")
