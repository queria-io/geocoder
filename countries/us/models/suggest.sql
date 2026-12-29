{{ config(materialized='external',location='.cache/suggest.parquet',format='parquet') }}
with streets as (
 select st, street, 'NAD' as layer, min(id) as id from read_parquet('.cache/points/st=*/*.parquet',hive_partitioning=true)
 where coalesce(upper(lifecycle),'') not in ('RETIRED','INACTIVE','DELETED')
 group by st,street
 union all
 select 'CA',street,'LA County eGIS',min(id) from '.cache/la.parquet' group by street
 union all
 select st,street,'ADDRFEAT',min(id) from '.cache/roads/*.parquet'
 join read_csv('.cache/states.csv',all_varchar=true) on left(geoid,2)=state_code
 group by st,street
), names as (
 select st, {{clean("street")}} as name, layer, id
 from streets where street is not null
)
select *, st||' '||name as state_name
from names where name!=''
qualify row_number() over (partition by name,st order by layer,id)=1
