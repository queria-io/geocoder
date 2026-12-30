create macro norm(s) as regexp_replace(lower(nfc_normalize(s)), '[^a-z0-9åäöšžéüáčđŋŧ-]', '', 'g');
create temp table sites as
select address_key id, address_name_fin fi,address_name_swe sv,
 postal_office_fin town,postal_office_swe stad, postal_code pc, municipality_number mun,
 concat(number_part_of_address_number,subdivision_letter_of_address_number,
 if(number_part_of_address_number2 is null,'','-'),number_part_of_address_number2,subdivision_letter_of_address_number2) h,
 round(latitude,7) lat,round(longitude,7) lng
from read_parquet('.cache/ryhti-20260930/*/*.parquet',hive_partitioning=false)
where number_part_of_address_number is not null and coalesce(address_name_fin,address_name_swe) is not null
and ($pilot=false or left(postal_code,2) in ('00','22'));
create temp view names as select *,unnest(list_distinct([fi,sv])) street from sites;
copy (
 select 'a:'||norm(street)||':'||norm(h) k,to_json([id,street,h,pc,town,stad,mun,lat::varchar,lng::varchar])::varchar v from names
 union all
 select 'g:'||floor(lat*200)::int||':'||floor(lng*100)::int,to_json([id,coalesce(fi,sv),h,pc,town,stad,mun,lat::varchar,lng::varchar])::varchar from sites
 union all
 select distinct 's:'||left(norm(street),4),to_json([street,pc,mun])::varchar from names
) to '.cache/entries.parquet' (format parquet);
