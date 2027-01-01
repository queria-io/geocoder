{% macro trunk_keys() %}
-- Wisconsin parcel data uses CTH and STH for county and state trunk highways.
-- Keep the source street for display and change only the lookup key.
, trunk_candidates as (
 select p.*, unnest(case
   when regexp_full_match(s.name_key,'(CTH|CR|COUNTY HWY) [A-Z]+')
     then ['CR ', 'COUNTY HWY ', 'CTH ']
   when regexp_full_match(s.name_key,'(STH|SR) [0-9]+')
     then ['SR ', 'STH ']
   when regexp_full_match(s.name_key,'(USH|US) [0-9]+')
     then ['US ', 'USH ']
 end) || split_part(s.name_key,' ',-1) as name_key
 from locations p join {{ref('streets')}} s using(street)
 where p.placement in ('Parcel center','Interior footprint (inferred)') and starts_with(p.id,'LOCAL:') and p.zip is not null
), trunks as (
 select c.* replace(c.provider||' (trunk highway spelling)' as provider)
 from trunk_candidates c
 anti join (select house,zip,name_key from locations join {{ref('streets')}} using(street)) p
 using(house,zip,name_key)
 qualify count(*) over(partition by house,zip,name_key)=1
)
{% endmacro %}
