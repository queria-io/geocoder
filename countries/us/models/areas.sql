with names as (
 select USPS st, GEOID id, regexp_replace(NAME,' (city|town|borough|CDP|village|municipality|zona urbana|comunidad)$','') city,
 INTPTLAT::double lat, INTPTLONG::double lng
 from read_csv('.cache/gaz.txt',delim='|',all_varchar=true)
)
select 'C:'||upper(strip_accents(replace(city,'.',''))) k,
 to_json({kind:'place',st:st,id:id,city:city,lat:lat,lng:lng})::varchar v from names
union all
select 'Z:'||GEOID,to_json({kind:'zcta',id:GEOID,lat:INTPTLAT::double,lng:INTPTLONG::double})::varchar
from read_csv('.cache/zcta.txt',delim='|',all_varchar=true)
union all
-- A sole active subdivision spans its county. Use it to verify road sides,
-- never as a place centroid or as a postal ZIP.
select 'C:'||upper(strip_accents(replace(regexp_replace(NAME,' (borough|township|town|city|municipality)$',''),'.',''))),
 to_json({kind:'subdivision',st:USPS,id:GEOID,geoid:left(GEOID,5)})::varchar
from (
 select * from read_csv('.cache/subdivisions.txt',delim='|',all_varchar=true)
 qualify count(*) over(partition by left(GEOID,5))=1
)
where FUNCSTAT in ('A','B','C','G') and regexp_matches(NAME,' (borough|township|town|city|municipality)$')
union all
select 'D:'||USPS, to_json({kind:'cdp',placeIds:list(GEOID order by GEOID)})::varchar
from read_csv('.cache/gaz.txt',delim='|',all_varchar=true) where LSAD='57' group by USPS
{% if env_var('POSTAL_TRIAL','') == '1' %}
union all
-- These rows only corroborate a road ZIP. They never identify a municipality.
select 'C:' || city, to_json({kind:'postal_city', st:st, zip:zip, id:example})::varchar
from (
 select st, {{ clean('postal') }} as city, zip, min(id) as example
 from read_parquet('.cache/nad/*.parquet')
 {% if env_var('POSTAL_EXCLUSIONS','') == '1' %}
 anti join read_parquet('.cache/postal_exclusions.parquet') omitted
 on omitted.state=st and omitted.num=try_cast(regexp_extract(house,'[0-9]+') as bigint)
 {% endif %}
 where regexp_full_match(zip,'[0-9]{5}') and regexp_matches(st,'^[A-Z]{2}$')
   and regexp_matches(house,'[0-9]') and {{ clean('postal') }} <> ''
   and coalesce(upper(lifecycle),'') not in ('RETIRED','INACTIVE','DELETED')
 group by st, {{ clean('postal') }}, zip
)
{% endif %}
{% if env_var('ZBP_TRIAL','') == '1' %}
union all
-- A statistical city label only corroborates an existing road ZIP.
select 'C:' || {{ clean('city') }},
       to_json({kind:'postal_city',st:st,zip:zip,id:'ZBP23:'||st||':'||zip})::varchar
from read_csv('.cache/zbp-cities.csv',header=true,all_varchar=true)
where regexp_full_match(zip,'[0-9]{5}') and regexp_full_match(st,'[A-Z]{2}')
qualify count(*) over(partition by st,zip)=1
{% endif %}
{% if env_var('PLACE_BOUNDS','') == '1' %}
union all
-- Keep homonyms across state lines. The resolver tests the place name alone.
select 'C:' || city, to_json({kind:'place_bounds',
  boxes:list([west::double,south::double,east::double,north::double] order by west,south,east,north)})::varchar
from read_csv('.cache/place_bounds.csv',header=true,all_varchar=true)
group by city
{% endif %}
{% if env_var('ZCTA_NEIGHBORS','') == '1' %}
union all
-- A shared polygon edge supports a locality conflict. Never substitute a ZCTA for a ZIP.
select 'N:'||st||':'||zip||':'||adjacent,
       to_json({kind:'neighbor',city:city,id:'ZBP23:'||st||':'||zip||'|ZCTA520:'||zip||':'||adjacent})::varchar
from (
 select st,zip,city from read_csv('.cache/zbp-cities.csv',header=true,all_varchar=true)
 qualify count(*) over(partition by st,zip)=1
) cities
join (
 select z1 as zip,z2 as adjacent from read_csv('.cache/zcta-edges.csv',header=true,all_varchar=true)
 union all
 select z2,z1 from read_csv('.cache/zcta-edges.csv',header=true,all_varchar=true)
) edges using(zip)
{% endif %}
