"""Generate a reproducible in-index street challenge without exporting addresses."""

import duckdb

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.execute("""copy (
with rows as (
select k,unnest(v::json[]) r from '.cache/ipea/clusters.parquet'
), parsed as (
select k,r->>0 locality,r->>1 postal,(r->>4)::int observations,(r->>5)::double spread,
(r->>6)::bigint as line from rows
), eligible as (
select *,split_part(k,'|',1) as state from parsed
qualify count(*) over(partition by k,locality,postal)=1
)
select k,locality,postal,line,state from eligible
where observations>=2 and spread<=50 and length(locality)>0
qualify row_number() over(partition by state order by hash(line),line)<=100
order by state,k,line
) to '.cache/cluster-test.jsonl' (format json)""")
