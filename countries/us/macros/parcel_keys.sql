{% macro parcel_keys() %}
{% set wi_trial = env_var("WI_GAPS","") == "1" %}
-- Only borrow a spelling already present in a TIGER road in the same ZIP.
, road_keys as (
 select distinct zip,name_key from '.cache/roads.parquet'
 join {{ref('streets')}} using(street)
), parcel_spellings as (
 select p.* replace(p.provider||' (alternate key from U.S. Census Bureau TIGER/Line)' as provider),s.name_key as original_key,r.name_key as road_key
 from locations p join {{ref('streets')}} s using(street)
 join road_keys r on r.zip=p.zip and replace(r.name_key,' ','') in
   (replace(s.name_key,' ',''), right(p.house,1)||replace(s.name_key,' ',''))
 where p.placement in ('Parcel center','Interior footprint (inferred)','Parcel interior address point') and starts_with(p.id,'LOCAL:')
 and regexp_full_match(p.house,'[0-9]+[NSEW]')
 and r.name_key<>s.name_key
{% if env_var('PARCEL_LOCALITY','') == '1' or wi_trial %}
 union all
 -- A parcel letter suffix may be separated from the number by a space.
 select p.* replace (p.provider||'{{ " (separated letter suffix)" if wi_trial else " (compass moved from number)" }}' as provider),
        s.name_key, right(p.house,1)||' '||s.name_key
 from locations p join {{ref('streets')}} s using(street)
 anti join road_keys r on r.zip=p.zip and regexp_matches(p.house,'[NSEW]$') and r.name_key=right(p.house,1)||' '||s.name_key
 where p.placement in ('Parcel center','Interior footprint (inferred)','Parcel interior address point') and starts_with(p.id,'LOCAL:')
 and regexp_full_match(p.house,'[0-9]+{{ "[A-Z]" if wi_trial else "[NSEW]" }}') and p.zip is not null
 and not regexp_matches(s.name_key,'^(N|S|E|W|NE|NW|SE|SW) ')
{% endif %}
{% if wi_trial %}
), expanded as (
 select * from parcel_spellings
 union all
 -- A compass preceding a highway keeps the jurisdiction after the compass.
 select * replace (
   provider||' (expanded highway)' as provider,
   split_part(road_key,' ',1)||case split_part(road_key,' ',2)
     when 'USH' then ' UNITED STATES HWY ' else ' STATE HWY ' end
     ||split_part(road_key,' ',3) as road_key)
 from parcel_spellings
 where regexp_full_match(road_key,'[NSEW] (USH|STH) [0-9]+')
{% endif %}
), alternate as (
 select c.* exclude(original_key,road_key) replace(
   left(c.house,-1) as house, c.road_key as street
 ),c.road_key as name_key
 from {{ 'expanded' if wi_trial else 'parcel_spellings' }} c
 anti join (select house,zip,name_key from locations join {{ref('streets')}} using(street)) p
 on p.house=left(c.house,-1) and p.zip=c.zip and p.name_key=c.road_key
 qualify count(*) over(partition by left(c.house,-1),c.zip,c.road_key)=1
)
{% endmacro %}
