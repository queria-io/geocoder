create macro fold(s) as regexp_replace(strip_accents(replace(replace(replace(
 lower(nfc_normalize(s)), 'æ','ae'),'ø','oe'),'å','aa')), '[^a-z0-9]', '', 'g');

create table sites as
select street, house_number, postal_code, postal_town, district, local_government_code,
       round(latitude,7) as lat, round(longitude,7) as lon, min(source_row) as id, count(*) as registrations
from '.cache/addresses.parquet' join '.cache/municipalities.parquet' using(source_row)
where (not $pilot or local_government_code in ('0101','0825'))
  and ($omit = '' or local_government_code is distinct from $omit)
group by all;

create table items as
select fold(street) as road, lower(house_number) as num, postal_code, lat,lon,
  json_array(street,house_number,postal_code,postal_town,district,local_government_code,lat,lon,id,registrations)::varchar as v
from sites;

create table suggestions as
with roads as (select distinct fold(street) as road,street,postal_code,postal_town from sites),
prefixes as (select left(road,i) as prefix, street, postal_code, postal_town
from roads, unnest(range(2,length(road)+1)) t(i))
select 's/'||prefix as k,json_array(street,postal_code,postal_town)::varchar as v
from prefixes qualify row_number() over(partition by prefix order by length(street),street,postal_code,postal_town)<=5;

copy (
select 'h/'||road||'/'||num as k,v from items
union all
select 'g/'||floor(lat*500)::integer||'/'||floor(lon*250)::integer,v from items
union all select 'r/'||road||'/'||postal_code,v from items
union all
select distinct 'p/'||fold(street),json_array(postal_code,local_government_code)::varchar from sites
union all select k,v from suggestions
) to '.cache/entries.parquet' (format parquet);
