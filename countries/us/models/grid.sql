{{ config(materialized='external',location='.cache/grid.parquet',format='parquet') }}
{% set trial = env_var('GRID_PARCEL_TRIAL','') == '1' %}
{% if trial and (env_var('HOLDOUT','') != 'prefix-pairs' or env_var('REGION','') != 'GX') %}
{{ exceptions.raise_compiler_error('Grid parcel support requires an isolated GX build') }}
{% endif %}
{% set routes = env_var('GRID_ROUTE_TRIAL','') == '1' %}
{% if routes and not trial %}
{{ exceptions.raise_compiler_error('Grid route aliases require the prefix parcel trial') }}
{% endif %}
{% set neighbors = env_var('GRID_NEIGHBOR_TRIAL','') == '1' %}
{% if neighbors and not routes %}
{{ exceptions.raise_compiler_error('Grid neighbors require the grid route trial') }}
{% endif %}
with original as (
 select st,id,street,zip,a,b,parity,line,geoid,prefix,name_key from '.cache/grid/*.parquet'
 join {{ref('streets')}} using(street)
 join read_csv('.cache/states.csv',all_varchar=true) on left(geoid,2)=state_code
)
{% if trial %}
{{ parcel_pairs(true,routes) }}
{% endif %}
, sides as (
 select * from original
 {% if routes %}
 -- A local parcel must corroborate the same lettered county route on a
 -- numbered side. Keep the Census spelling and side ID in the payload.
 union all
 select r.* replace(w.label as name_key)
 from original r
 join (
   select distinct g.geoid,g.zip,g.prefix,g.name_key,n.name_key as label
   from original g join numbered n
     on g.geoid=n.county_id and g.zip=n.zip and g.prefix=n.axis
     and split_part(g.name_key,' ',3)=split_part(n.name_key,' ',2)
     and n.n between least(g.a::bigint,g.b::bigint) and greatest(g.a::bigint,g.b::bigint)
     and g.parity=if(n.n%2=0,'E','O')
   where n.unique_site and regexp_full_match(g.name_key,'CO (HWY|RD) [A-Z]{1,2}')
     and regexp_full_match(n.name_key,'(CR|CTY) [A-Z]{1,2}')
 ) w using(geoid,zip,prefix,name_key)
 anti join original o on o.geoid=r.geoid and o.zip=r.zip and o.prefix=r.prefix and o.name_key=w.label
 {% endif %}
)
{% if trial %}
{% if neighbors %}
-- A number outside a pair must be nearer to both members than to the
-- next parcel, and no more than one observed spacing beyond the pair.
, ordered as (
 select *,lag(n) over w as prev_n,lead(hi) over w as next_n
 from pairs where regexp_full_match(name_key,'(CR|CTY) [A-Z]{1,2}')
 window w as (partition by county_id,name_key,axis,zip order by n)
), intervals as (
 select *,false as outside_pair from close_pairs
 union all
 select o.* exclude(prev_n,next_n) replace(t.lo as n,t.upper_n as hi),true
 from ordered o, lateral (values
   (greatest(2*o.n-o.hi-1,floor((o.prev_n+o.hi)/2)::bigint),o.n),
   (o.hi,least(2*o.hi-o.n+1,ceil((o.next_n+o.n)/2)::bigint))
 ) t(lo,upper_n)
 where t.upper_n-t.lo>1 and o.unique_site and o.hi_unique
   and 111195*sqrt((lat-hi_lat)^2+((lng-hi_lng)*cos(radians((lat+hi_lat)/2)))^2) between 0.001 and 1000
)
{% endif %}
, supported as (
 select r.*, list(struct_pack(lo:=p.n,hi:=p.hi,x:=p.lng,y:=p.lat,u:=p.hi_lng,v:=p.hi_lat,
                              first_id:=p.id,last_id:=p.hi_id
                              {% if neighbors %},neighbor:=p.outside_pair{% endif %}
                              {% if routes %},"both":=regexp_full_match(p.name_key,'(CR|CTY) [A-Z]{1,2}'){% endif %}) order by {% if neighbors %}p.outside_pair,{% endif %}p.n)
               filter(where p.n is not null) as bounds
 from (select *,row_number() over () as side_no from sides) r
 left join {{ 'intervals' if neighbors else 'close_pairs' }} p on r.geoid=p.county_id and r.zip=p.zip and r.prefix=p.axis
   and r.name_key=p.name_key and (r.parity=if(p.n%2=0,'E','O')
      {% if routes %}or regexp_full_match(p.name_key,'(CR|CTY) [A-Z]{1,2}'){% endif %})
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
