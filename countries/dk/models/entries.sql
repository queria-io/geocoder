create macro fold(s) as regexp_replace(strip_accents(replace(replace(replace(
 lower(nfc_normalize(s)), 'æ','ae'),'ø','oe'),'å','aa')), '[^a-z0-9]', '', 'g');

create table sites as
select street, house_number, postal_code, postal_town, district, local_government_code,
       round(latitude,7) as lat, round(longitude,7) as lon, min(source_row) as id
from '.cache/addresses.parquet' join '.cache/municipalities.parquet' using(source_row)
where (not $pilot or local_government_code in ('0101','0825'))
  and ($omit = '' or local_government_code is distinct from $omit)
group by all;

create table items as
select fold(street) as road, lower(house_number) as num, lat,lon,
  json_array(street,house_number,postal_code,postal_town,district,local_government_code,lat,lon,id)::varchar as v
from sites;

copy (
select 'h/'||road||'/'||num as k,v from items
) to '.cache/entries.parquet' (format parquet);
