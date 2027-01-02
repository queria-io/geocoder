create macro fold(s) as regexp_replace(strip_accents(replace(replace(replace(
 lower(nfc_normalize(s)), 'æ','ae'),'ø','oe'),'å','aa')), '[^a-z0-9]', '', 'g');

create table sites as
select street, house_number, postal_code, postal_town, district, local_government_code,
       round(latitude,7) as lat, round(longitude,7) as lon, min(source_row) as id, count(*) as registrations,
       list_sort(list(unit) filter (where regexp_full_match(unit,
         '(st|kl|[0-9]{1,2})( (tv|th|mf|[0-9]{1,4}))?'))) as units
from '.cache/addresses.parquet' join '.cache/municipalities.parquet' using(source_row)
where (not $pilot or local_government_code in ('0101','0825'))
  and ($omit = '' or local_government_code is distinct from $omit)
group by all;

create table items as
select fold(street) as road, lower(house_number) as num, postal_code, lat,lon, units,
  json_array(street,house_number,postal_code,postal_town,district,local_government_code,lat,lon,id,registrations)::varchar as v
from sites;

create table suggestions as
with roads as (select distinct fold(street) as road,street,postal_code,postal_town from sites),
prefixes as (select left(road,i) as prefix, street, postal_code, postal_town
from roads, unnest(range(2,length(road)+1)) t(i))
select 's/'||prefix as k,json_array(street,postal_code,postal_town)::varchar as v
from prefixes qualify row_number() over(partition by prefix order by length(street),street,postal_code,postal_town)<=5;

copy (
select 'h/'||road||'/'||num as k,
  case when units is null then v else left(v,length(v)-1)||','||to_json(units)::varchar||']' end as v
from items
union all
select 'g/'||floor(lat*500)::integer||'/'||floor(lon*250)::integer,v from items
union all select 'r/'||road||'/'||postal_code,v from items
union all
select 'n/'||road||'/'||regexp_extract(num,'[0-9]+'),v from items where regexp_matches(num,'[a-z]$')
union all select 'l/'||left(road,1)||'/'||num,v from items where length(v->>0)>20
union all select k,v from suggestions
) to '.cache/entries.parquet' (format parquet);
