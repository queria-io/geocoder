{% macro parcel_pairs(directional=false, route_pairs=false) %}
-- Build consecutive same-parity intervals before joining to road sides.
, numbered as (
 {% if directional %}
 select geoid county_id,name_key,n,axis,zip,count(*)=1 unique_site,
        min(id) id,min(lng) lng,min(lat) lat
 from '.cache/support.parquet' join {{ref('streets')}} using(street)
 where axis in ('N','W') and regexp_full_match(zip,'[0-9]{5}')
 group by geoid,name_key,n,axis,zip
 {% else %}
 select substr(id,9,5) county_id,name_key,cast(house as bigint) n,
        count(*)=1 unique_site, min(id) id,min(lng) lng,min(lat) lat,min(zip) zip
 from locations join {{ref('streets')}} using(street)
 where placement='Parcel center' and starts_with(id,'LOCAL:wi')
 and regexp_full_match(house,'[0-9]{1,9}')
 group by county_id,name_key,n
 {% endif %}
), pairs as (
 select *,lead(n) over w hi,lead(id) over w hi_id,lead(zip) over w hi_zip,
        lead(lat) over w hi_lat,lead(lng) over w hi_lng,lead(unique_site) over w hi_unique
 from numbered
 window w as (partition by county_id,name_key,{% if directional %}axis,zip,{% endif %}{% if route_pairs %}if(regexp_full_match(name_key,'(CR|CTY) [A-Z]{1,2}'),-1,n%2){% else %}n%2{% endif %} order by n)
)
{% if directional %}
, close_pairs as (
 select * from pairs
 where unique_site and hi_unique and hi-n>2
   and 111195*sqrt((lat-hi_lat)^2+((lng-hi_lng)*cos(radians((lat+hi_lat)/2)))^2) between 0.001 and 1000
)
, directional_bounds as (
 select 'D:'||axis||':'||zip||':'||name_key k,
        to_json({kind:'support',geoid:county_id,bounds:list(struct_pack(
          lo:=n,hi:=hi,x:=lng,y:=lat,u:=hi_lng,v:=hi_lat,first_id:=id,last_id:=hi_id
        ) order by n)})::varchar v
 from close_pairs
 group by county_id,axis,zip,name_key
)
{% else %}
, supports as (
 select r.id, list(struct_pack(lo:=p.n,hi:=hi,x:=lng,y:=lat,u:=hi_lng,v:=hi_lat,
                               first_id:=p.id,last_id:=hi_id) order by n) as bounds
 from '.cache/roads.parquet' r join {{ref('streets')}} s using(street)
 join pairs p on p.county_id=r.geoid and p.name_key=s.name_key
   and (p.zip is null or p.zip=r.zip) and (p.hi_zip is null or p.hi_zip=r.zip)
   and p.n%2=if(r.parity='E',0,1)
   and p.hi > least(r.a::bigint,r.b::bigint) and p.n < greatest(r.a::bigint,r.b::bigint)
 where r.parity in ('E','O') and p.unique_site and p.hi_unique and hi-n>2
 group by r.id
)
{% endif %}
{% endmacro %}
