{{ config(materialized='external',location='.cache/entries.parquet',format='parquet') }}
-- Keep existing road coverage intact. Source point IDs are stored in the key evidence.
with numbered_sides as (
 select distinct zip,name_key,parity
 from '.cache/roads.parquet' join {{ref('streets')}} using(street)
)
select 'R:'||name_key k,to_json({kind:'range',
 id:concat_ws('|','PAIR',id,last_id,'NAD'),street:street,zip:zip,a:n,b:hi,
 parity:if(n%2=0,'E','O'),line:[[x,y],[u,v]],
 provider:'USDOT NAD r24',strategy:'rooftop_interval'})::varchar v
from {{ref('intervals')}} p
anti join numbered_sides s on s.zip=p.zip and s.name_key=p.name_key
 and s.parity in ('B',if(p.n%2=0,'E','O'))
where placement='Structure - Rooftop' and next_placement='Structure - Rooftop'
