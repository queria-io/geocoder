{{ config(materialized='table') }}
with numbered as (
 select zip,name_key,cast(house as bigint) n, min(id) id,min(lng) x,min(lat) y,count(*)=1 singleton,
 min(street) street,min(placement) placement
 {% if var is defined and var('local_intervals',false) %}
 ,min(city) city,min(geoid) geoid,min(provider) provider
 {% endif %}
 from '.cache/points.parquet' join {{ ref('streets') }} using(street)
 where regexp_full_match(house,'[0-9]{1,9}') and zip is not null
 and coalesce(placement,'')!='Linear Geocode' and coalesce(upper(lifecycle),'') not in ('RETIRED','INACTIVE','DELETED')
 group by zip,name_key,n
), consecutive as (
 select *, lead(n) over w hi, lead(id) over w last_id,lead(x) over w u,lead(y) over w v,
 lead(singleton) over w last_singleton,lead(placement) over w next_placement
 {% if var is defined and var('local_intervals',false) %}
 ,lead(city) over w other_city,lead(geoid) over w other_geoid,lead(provider) over w other_provider
 {% endif %}
 from numbered window w as (partition by zip,name_key,n%2 order by n)
)
select * from consecutive where singleton and last_singleton and hi-n>2
 and 111195*sqrt((y-v)^2+((x-u)*cos(radians(y)))^2) between 0.001 and 1000
