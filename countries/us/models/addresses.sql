{% if env_var('GRID_AXIS_TRIAL','') == '1' and (not env_var('HOLDOUT','') or env_var('COMPACT_ROWS','') == '1') %}
{{ exceptions.raise_compiler_error('Grid axes require an isolated object-row build') }}
{% endif %}
{% set gap_prefix = 'METRO:' if env_var('MN_PARCELS','') else ('LOCAL:wi12-' if env_var('LOCAL_SITES','').startswith('wi12-') else '') %}
{% set road_cities_enabled = env_var('ROAD_CITY_HINTS','') == '1' and env_var('LOCAL_SITES','') and env_var('SITE_ALIASES','') == '1' and env_var('PARCEL_LOCALITY','') == '1' %}
{% set wi_gaps = env_var('WI_GAPS','') == '1' and env_var('WI_FOOTPRINTS','') %}
with {{ 'source_locations' if road_cities_enabled or wi_gaps else 'locations' }} as (
 select house,street,zip,city,postal,urb,county,lat::double lat,lng::double lng,provider,placement,id{% if wi_gaps %},recovered{% endif %}
 from '.cache/points.parquet'
 where coalesce(upper(lifecycle),'') not in ('RETIRED','INACTIVE','DELETED')
 qualify row_number() over(partition by house,street,zip,lat,lng,city,urb order by {% if wi_gaps %}recovered,{% endif %}{% if gap_prefix %}starts_with(id,'{{gap_prefix}}'),{% endif %}id)=1
{% if wi_gaps %}
), supported as (
 select p.id,min(r.zip) zip,min(r.id) side
 from source_locations p join {{ref('streets')}} s using(street)
 join (select r.*,n.name_key from '.cache/roads.parquet' r join {{ref('streets')}} n using(street)) r
 on s.name_key=r.name_key and r.geoid=right(split_part(p.id,':',2),5)
 and try_cast(p.house as bigint) between least(r.a::bigint,r.b::bigint) and greatest(r.a::bigint,r.b::bigint)
 and (r.parity='B' or r.parity=if(try_cast(p.house as bigint)%2=0,'E','O'))
 where p.zip is null and regexp_full_match(r.zip,'[0-9]{5}')
 group by p.id having count(distinct r.zip)=1
), filled as (
 select * from source_locations where zip is not null
 union all
 select p.* replace(h.zip as zip,p.provider||' + TIGER/Line 2026 (ZIP inferred from side '||h.side||')' as provider)
 from source_locations p join supported h using(id)
), locations as (
 select p.* exclude(recovered) from filled p join {{ref('streets')}} s using(street)
 qualify not recovered or bool_and(recovered) over(partition by {{clean('house')}},name_key,zip)
{% endif %}
{% if env_var('FL_PARCELS','') and env_var('FL_CITY_HINTS','') == '1' %}
), hints as (
 select zip, city as hint
 from locations
 where starts_with(id,'FLDOR:') and city is not null
 group by zip, city
 qualify count(*) * 2 > sum(count(*)) over(partition by zip)
     and regexp_full_match(city,'[A-Za-z .''-]+')
), candidates as (
 select locations.* replace (
   if(starts_with(id,'FLDOR:') and city is null, hint, postal) as postal,
   if(starts_with(id,'FLDOR:') and city is null and hint is not null,
      placement||' (city inferred from ZIP majority)', placement) as placement
 )
 from locations left join hints using (zip)
{% endif %}
 )
{% if road_cities_enabled %}
{{ road_cities() }}
{% endif %}
{% set parcel_keys_enabled = wi_gaps or env_var('PARCEL_ROAD_KEYS','') == '1' and env_var('SITE_ALIASES','') == '1' and env_var('LOCAL_SITES','') %}
{% if parcel_keys_enabled %}
{{ parcel_keys() }}
{% endif %}
{% set trunks_enabled = env_var('REGION','') == 'WI' and (env_var('WI_FOOTPRINTS','') or (parcel_keys_enabled and env_var('TRUNK_KEYS','') == '1')) %}
{% if trunks_enabled %}
{{ trunk_keys() }}
{% if env_var("WI_EDGES","") == "1" %}{{ parcel_edges() }}{% endif %}
{% endif %}
{% if env_var('TIGER_NAMES','') %}
{{ tiger_names() }}
{% endif %}
{% set support = env_var('POINT_SUPPORT','') != '' %}
, points as (
 select 'P:'||{{clean('house')}}||' '||name_key k,
 to_json({kind:'address',id:id,house:house,street:street,zip:zip,city:city,postal:postal,urb:urb,county:county,
 lat:lat,lng:lng,provider:provider,placement:placement
 {% if support %},postalEvidence:if(h.hint is null,null,'ZBP23:'||h.hint||':'||h.evidence){% endif %}
 {% if road_cities_enabled and env_var('ZCTA_CITY_HINTS','') == '1' %},areaCity:area_city{% endif %}
 {% if env_var('USGS_PR_TRIAL','') == '1' and env_var('REGION') == 'PR' %}
 ,pointLevel:if(starts_with(id,'USGS-NSD-'),'facility',null),
 pointSource:if(starts_with(id,'USGS-NSD-'),provider,null)
 {% elif env_var('MN_PARCELS','') %}
 ,pointLevel:if(starts_with(id,'METRO:'),'parcel',null),
 pointSource:if(starts_with(id,'METRO:'),provider,null)
 {% elif env_var('LOCAL_SITES','') %}
 ,pointLevel:if(starts_with(id,'FLDOR:') or (starts_with(id,'LOCAL:') and placement in ('Parcel center','Parcel interior address point','Interior footprint (inferred)')),'parcel',null),
 pointSource:if(starts_with(id,'LOCAL:') or starts_with(id,'FLDOR:'),provider,null)
 {% elif env_var('OAKLAND_PARCELS','') == '1' or env_var('FL_PARCELS','') %}
 ,pointLevel:if(starts_with(id,'OC:') or starts_with(id,'FLDOR:'),'parcel',null),
 pointSource:if(starts_with(id,'OC:') or starts_with(id,'FLDOR:'),provider,null)
 {% endif %}
 })::varchar v
 from {% if env_var('FL_PARCELS','') and env_var('FL_CITY_HINTS','') == '1' %}candidates{% else %}locations{% endif %}
 join {{ref('streets')}} using(street)
 {% if support %}
 left join (select id,hint,evidence from {{ref('point_support')}} where hint is not null) h using(id)
 union all
 select 'P:'||p.house||' '||h.target,
 to_json({kind:'address',id:p.id||'|TIGER2026:'||h.evidence,house:p.house,street:p.street,zip:p.zip,
 city:p.city,postal:p.postal,urb:p.urb,county:p.county,lat:p.lat,lng:p.lng,provider:p.provider,
 placement:p.placement,pointSource:'NAD + Census TIGER/Line 2026 (inferred street alias)'})::varchar
 from locations p join {{ref('point_support')}} h using(id) where h.hint is null
 {% endif %}
 {% if gap_prefix %}
 -- Only fill an unoccupied normalized address with a unique parcel.
 qualify not starts_with(id,'{{gap_prefix}}') or
   count(*) over(partition by {{clean('house')}},name_key,zip)=1
 {% endif %}
{% if parcel_keys_enabled or trunks_enabled %}
 union all select 'P:'||house||' '||name_key,
 to_json({kind:'address',id:id,house:house,street:street,zip:zip,city:city,postal:postal,urb:urb,county:county,
 lat:lat,lng:lng,provider:provider,placement:placement,pointLevel:'parcel',pointSource:provider})::varchar
 from (
 {% if parcel_keys_enabled %}select * from alternate{% endif %}
 {% if parcel_keys_enabled and trunks_enabled %}union all by name{% endif %}
 {% if trunks_enabled %}select * from trunks{% endif %}
 {% if env_var("WI_EDGES","") == "1" %}union all by name select * from frontage{% endif %}
 )
{% endif %}
{% if env_var('TIGER_NAMES','') %}
 union all
 select 'P:'||house||' '||target,
 to_json({kind:'address',id:id||'|'||evidence,house:house,street:street,zip:zip,
 city:city,postal:postal,urb:urb,county:county,lat:lat,lng:lng,provider:provider,
 placement:placement,pointSource:'NAD + Census TIGER/Line 2026 street names'})::varchar
 from unique_keys
{% endif %}
 )
{% set directional = env_var('DIRECTIONAL_PAIRS','') == '1' %}
{% if directional and (env_var('REGION','') != 'WI' or env_var('HOLDOUT','') != 'directional' or env_var('LOCAL_SITES','') or env_var('NAD_PAIRS','') or env_var('GRID_AXIS_TRIAL','') != '1') %}
{{ exceptions.raise_compiler_error('Directional supports require an isolated Wisconsin grid trial') }}
{% endif %}
{% set pair_trial = directional or env_var('PARCEL_PAIRS','') == '1' and env_var('LOCAL_SITES','') and env_var('REGION') == 'WI' %}
{% set nad_trial = env_var('NAD_PAIRS','') in ('1','sparse') %}
{% if nad_trial %}
{% if env_var('HOLDOUT','') != 'nad-pairs' or pair_trial or env_var('LOCAL_SITES','') %}
{{ exceptions.raise_compiler_error('NAD pairs require an isolated NAD-only trial') }}
{% endif %}
{{ nad_pairs(env_var('NAD_PAIRS','') == 'sparse') }}
{% elif pair_trial %}
{{ parcel_pairs(directional) }}
{% endif %}
, sides as (
 select 'R:'||name_key k,to_json({kind:'range',id:id,street:street,zip:zip,a:a::bigint,b:b::bigint,
 parity:parity,line:line::json,geoid:geoid
 {% if env_var("GRID_AXIS_TRIAL","") == "1" %}
 ,axes:axes
 {% endif %}
 {% if (pair_trial and not directional) or nad_trial %}
 ,bounds:bounds
 {% endif %}
 {% if env_var('RURAL_COUNTIES','') %}
 ,roofs:roofs::json
 {% endif %}
 })::varchar v
 from '.cache/roads.parquet' join {{ref('streets')}} using(street)
 {% if env_var('GRID_AXIS_TRIAL','') == '1' %}
 left join read_json_auto('.cache/axes.json', columns={geoid:'VARCHAR',axes:'STRUCT(W DOUBLE[], N DOUBLE[])'}) using(geoid)
 {% endif %}
 {% if nad_trial %}
 left join supports using(id,zip,a,b,parity,name_key)
 {% elif pair_trial and not directional %}
 left join supports using(id)
 {% endif %}
 {% if env_var('RURAL_COUNTIES','') %}
 left join '.cache/dwellings.parquet' using(id)
 {% endif %}
)
select * from points union all select * from sides
{% if directional %}union all select * from directional_bounds{% endif %}
{% if env_var('REGION') == 'PR' and env_var('HPMS_TRIAL','') == '1' %}
union all
select 'M:'||route||':'||tenth||':'||{{ clean('city') }} as k,
 to_json({kind:'street',strategy:'route_measure',id:section,geoid:county,
    street:route||' KM '||printf('%.1f',tenth::double/10),city:city,
    lat:lat::double,lng:lng::double})::varchar as v
from read_csv('.cache/measures.csv',header=true,all_varchar=true)
qualify count(*) over(partition by route,tenth)=1
{% if env_var('PR_ZONE_TRIAL','') == '1' %}
union all
-- Represent a single run by its sample nearest the Gazetteer internal point.
select 'M:'||route||':Z'||zcta||':'||{{ clean('city') }} as k,
 to_json({kind:'street',strategy:'route_zcta',id:section||':'||tenth||'|ZCTA:'||zcta,
   geoid:county,street:route,city:city,lat:lat,lng:lng})::varchar
from (
 select * replace (tenth::integer as tenth,lat::double as lat,lng::double as lng)
 from read_csv('.cache/pr-zones.csv',header=true,all_varchar=true)
 qualify count(*) over(partition by route,tenth)=1
) p
join read_csv('.cache/zcta.txt',delim='|',all_varchar=true) z on p.zcta=z.GEOID
window segment as (partition by route,county,zcta)
qualify count(*) over segment=max(tenth) over segment-min(tenth) over segment+1
 and row_number() over (partition by route,county,zcta order by
    (lat-z.INTPTLAT::double)^2 + ((lng-z.INTPTLONG::double)*cos(radians(z.INTPTLAT::double)))^2,tenth)=1
{% endif %}
union all
-- Keep only unique barrio names within each municipio.
select k,to_json({kind:'subdivision',strategy:'barrio',id:GEOID,geoid:county,
    city:NAME||', '||city,lat:INTPTLAT::double,lng:INTPTLONG::double})::varchar
from (
 select 'B:'||{{ clean("regexp_replace(NAME,' barrio(-pueblo)?$','')") }}||':'||{{ clean('city') }} k, *
 from read_csv('.cache/subdivisions.txt',delim='|',all_varchar=true)
 join read_csv('.cache/municipios.csv',header=true,all_varchar=true)
 on left(GEOID,5)=county
 where USPS='PR' and regexp_matches(NAME,' barrio(-pueblo)?$')
)
qualify count(*) over(partition by k)=1
{% endif %}
{% if env_var('EAS_ALIASES','') == '1' %}
{% if env_var('REGION') != 'CA' or env_var('HOLDOUT','') != 'sites' or 'sf-eas' not in env_var('LOCAL_SITES','').split(',') or env_var('COMPACT_ROWS','') == '1' %}
{{ exceptions.raise_compiler_error('EAS short forms require an isolated California site build with sf-eas and object rows') }}
{% endif %}
union all
{{ eas_aliases() }}
{% endif %}
