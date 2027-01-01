{{ config(materialized='external',location='.cache/entries.parquet',format='parquet') }}
with sides as (
 select r.id,r.zip,s.name_key,r.street,r.geoid,least(a::bigint,b::bigint) lo,
 greatest(a::bigint,b::bigint) up,parity,line::double[][] path
 from '.cache/roads.parquet' r join {{ref('streets')}} s using(street)
), nearby as (
 select p.*,r.id road,r.street,r.geoid,
 r.lo<=p.hi-2 and r.up>=p.n+2 overlaps_gap,
 (p.n between r.lo and r.up or p.hi between r.lo and r.up)
 and list_min(list_transform(r.path,lambda t:least(
 ((t[2]-p.y)^2+((t[1]-p.x)*cos(radians(p.y)))^2),
 ((t[2]-p.v)^2+((t[1]-p.u)*cos(radians(p.v)))^2))))<=(1000.0/111195)^2 anchored
 from {{ref('intervals')}} p join sides r on r.zip=p.zip and r.name_key=p.name_key
 and r.parity in ('B',if(p.n%2=0,'E','O')) and r.lo<=p.hi and r.up>=p.n
), gaps as (
 select * from nearby
 window g as (partition by zip,name_key,n)
 qualify not bool_or(overlaps_gap) over g and anchored
 and row_number() over(partition by zip,name_key,n order by anchored desc,geoid,road,street)=1
)
select 'R:'||name_key k,to_json({kind:'range',id:concat_ws('|','PAIR',geoid,road,id,last_id,'NAD'),
 street:street,zip:zip,a:n,b:hi,parity:if(n%2=0,'E','O'),line:[[x,y],[u,v]],geoid:geoid,
 provider:'USDOT NAD r24 + Census ADDRFEAT 2026',strategy:'address_point_interval'})::varchar v
from gaps
