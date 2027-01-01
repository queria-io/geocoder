{{ config(materialized='external',location='.cache/entries.parquet',format='parquet') }}
-- A TIGER side can have multiple spellings with the same ID.
with towns as (
  select kind,source_id,min(civic) civic,min(geo) geo
  from read_csv('.cache/towns.csv',all_varchar=true,header=true)
  group by kind,source_id having count(distinct geo)=1
), tagged as (
  select k,v,civic,geo from {{ ref('grid' if env_var('REGION')=='GX' else 'addresses') }} a
  left join towns t on json_extract_string(a.v,'$.id')=t.source_id
    and json_extract_string(a.v,'$.kind')=t.kind
)
select k,case when civic is null then v
  else json_merge_patch(v,json_object('civicTown',civic,'townGeoid',geo))::varchar end v
from tagged
