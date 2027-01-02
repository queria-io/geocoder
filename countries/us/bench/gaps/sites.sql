{{ config(materialized='external',location='.cache/entries.parquet',format='parquet') }}
-- Use only the interior of each interval. Neither endpoint is a derived address.
with endpoints as (
 select *,2.0/(hi-n) fraction from {{ ref('intervals') }}
 where city<>'' and regexp_full_match(zip,'[0-9]{5}')
 and placement='Site address' and next_placement='Site address'
 and starts_with(id,'LOCAL:') and starts_with(last_id,'LOCAL:')
)
select 'R:'||name_key k,to_json({kind:'range',id:concat_ws('|','PAIR',id,last_id,'SITE'),
 street:street,zip:zip,city:city,a:n+2,b:hi-2,parity:if(n%2=0,'E','O'),
 line:[[x+(u-x)*fraction,y+(v-y)*fraction],[u+(x-u)*fraction,v+(y-v)*fraction]],
 geoid:geoid,provider:provider,strategy:'address_point_interval'})::varchar v
from endpoints where geoid=other_geoid and provider=other_provider and city=other_city
union all
select 'R:'||name_key,to_json({kind:'range',id:id,street:street,zip:zip,a:a::bigint,b:b::bigint,
 parity:parity,line:line::json,geoid:geoid})::varchar
from '.cache/roads.parquet' join {{ref('streets')}} using(street)
