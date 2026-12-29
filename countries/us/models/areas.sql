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
