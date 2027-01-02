create macro fold(s) as regexp_replace(lower(strip_accents(s)), '[^a-z0-9]', '', 'g');
create table sites as
select 'n' || regexp_replace(lower(full_address_number),'\s','','g') || ':' ||
       left(fold(full_road_name),4) as civic,
       'g' || floor(latitude/0.003)::integer || ':' || floor(longitude/0.003)::integer as cell,
       json_array(address_id, full_address_number, full_road_name, suburb_locality,
                  town_city, territorial_authority, round(latitude,7), round(longitude,7))::varchar as v
from snapshot
where address_lifecycle='Current';
copy (select civic k,v from sites union all select cell k,v from sites)
to '.cache/entries.parquet' (format parquet);
