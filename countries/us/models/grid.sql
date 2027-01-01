{{ config(materialized='external',location='.cache/grid.parquet',format='parquet') }}
{% set trial = env_var('GRID_PARCEL_TRIAL','') == '1' %}
{% if trial and (env_var('HOLDOUT','') != 'prefix-pairs' or env_var('REGION','') != 'GX') %}
{{ exceptions.raise_compiler_error('Grid parcel support requires an isolated GX build') }}
{% endif %}
with sides as (
 select st,id,street,zip,a,b,parity,line,geoid,prefix,name_key from '.cache/grid/*.parquet'
 join {{ref('streets')}} using(street)
 join read_csv('.cache/states.csv',all_varchar=true) on left(geoid,2)=state_code
)
{% if trial %}
{{ parcel_pairs(true) }}
, supported as (
 select r.*, list(struct_pack(lo:=p.n,hi:=p.hi,x:=p.lng,y:=p.lat,u:=p.hi_lng,v:=p.hi_lat,
                              first_id:=p.id,last_id:=p.hi_id) order by p.n)
               filter(where p.n is not null) as bounds
 from (select *,row_number() over () as side_no from sides) r
 left join close_pairs p on r.geoid=p.county_id and r.zip=p.zip and r.prefix=p.axis
   and r.name_key=p.name_key and r.parity=if(p.n%2=0,'E','O')
   and p.hi>least(r.a::bigint,r.b::bigint) and p.n<greatest(r.a::bigint,r.b::bigint)
 group by all
)
{% endif %}
select 'G:'||st||':'||prefix||':'||name_key k,
 to_json({kind:'range',id:id,street:street,zip:zip,a:a::bigint,b:b::bigint,prefix:prefix,
 parity:parity,line:line::json,geoid:geoid
 {% if trial %},bounds:bounds{% endif %}})::varchar v
 from {{ 'supported' if trial else 'sides' }}
union all
select 'L:'||zip k, to_json({names:list(distinct street order by street)})::varchar v
 from sides where regexp_full_match(zip,'[0-9]{5}') group by zip
{% if env_var('GRID_SUFFIX_TRIAL','') == '1' %}
union all
-- Keep the full point only when its suffix identifies one record and
-- the ZIP has numeric grid ranges in the same state.
select 'H:'||st||':'||zip||':'||split_part(house,'-',2)::integer||' '||name_key as k,
 to_json({kind:'address',st:st,id:id,house:house,street:street,zip:zip,city:city,
 postal:postal,county:county,lat:lat::double,lng:lng::double,provider:provider,placement:placement})::varchar v
from read_parquet('.cache/points/st=*/*.parquet',hive_partitioning=true)
join {{ref('streets')}} using(street)
semi join (select distinct st,zip from sides where regexp_full_match(prefix,'[0-9]+-'))
 using(st,zip)
where regexp_full_match(house,'[0-9]+-[0-9]{1,2}')
 and regexp_full_match(zip,'[0-9]{5}')
 and coalesce(upper(lifecycle),'') not in ('RETIRED','INACTIVE','DELETED')
qualify count(*) over(partition by k)=1
{% endif %}
