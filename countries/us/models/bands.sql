{{ config(materialized='external',location='.cache/bands.parquet',format='parquet') }}
-- Cover both endpoints, including descending sides. Keep the same evidence.
with sides as (
  select k,v,cast(json_extract(v,'$.a') as bigint) a,cast(json_extract(v,'$.b') as bigint) b
  from {{ ref('addresses') }} where starts_with(k,'R:')
)
select 'B:' || band || ':' || substr(k,3) k, v
from sides, unnest(generate_series(least(a,b) // 500, greatest(a,b) // 500)) as buckets(band)
