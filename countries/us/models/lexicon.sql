{{ config(materialized='external',location='.cache/lexicon.parquet',format='parquet') }}
-- Limit each vocabulary to observed postal codes, including cross-state ZIPs.
with sources as (
 {% if env_var('ROADS_ONLY','') != '1' %}
 select distinct zip,street from read_parquet('.cache/points/st=*/*.parquet',hive_partitioning=true)
 where coalesce(upper(lifecycle),'') not in ('RETIRED','INACTIVE','DELETED')
 union all select distinct zip,street from '.cache/la.parquet'
 union all
 {% endif %}
 select distinct zip,street from '.cache/roads/*.parquet'
), names as (
 select distinct zip,{{clean("street")}} as label from sources
 where regexp_full_match(zip,'[0-9]{5}') and street is not null
)
select 'L:'||zip k,to_json({names:list(label order by label)})::varchar v
from names where label!='' group by zip
