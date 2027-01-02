{% macro road_cities() %}
{% set zcta = env_var('ZCTA_CITY_HINTS','') == '1' %}
-- Use the county from the reviewed parcel source, not the input address.
, road_labels as (
 select geoid,name_key,min(r.zip) as hint_zip,min(n.name) as hint_city
 from '.cache/roads.parquet' r join {{ref('streets')}} using(street)
 left join '.cache/site_cities.parquet' n on n.zip=r.zip
 group by geoid,name_key
 having count(distinct r.zip)=1 and count(distinct n.name)=1
), locations as (
 select p.* replace (
   coalesce(p.postal,h.hint_city) as postal,
   case when h.hint_city is not null
     then p.provider||' + U.S. Census Bureau TIGER/Line 2026 and ZBP 2023 (street city hint '||h.hint_zip||')'
     {% if zcta %}
     when z.hint is not null
     then p.provider||' + U.S. Census Bureau TIGER/Line 2026 ZCTA '||z.zcta||' and ZBP 2023 (city hint only)'
     {% endif %}
     else p.provider end as provider
 ) {% if zcta %},z.hint as area_city{% endif %}
 from source_locations p join {{ref('streets')}} s using(street)
 left join road_labels h on h.name_key=s.name_key
   and p.zip is null and p.postal is null and p.placement='Parcel center'
   and starts_with(p.id,'LOCAL:wi'||h.geoid||':')
   and h.hint_city is distinct from p.city
 {% if zcta %}
 left join '.cache/zcta_hints.parquet' z on z.id=p.id
   and h.hint_city is null and p.postal is null and p.zip is null
   and z.hint is distinct from p.city
 {% endif %}
)
{% endmacro %}
