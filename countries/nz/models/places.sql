-- A town centre is a ranking hint, never an address answer.
copy (
 select 't'||regexp_replace(lower(strip_accents(town_city)), '[^a-z0-9]', '', 'g') as k,
 json_array(0,'','',null,null,territorial_authority,median(latitude),median(longitude))::varchar v
 from read_parquet(getvariable('points'))
 where address_lifecycle='Current' and town_city is not null
 group by 1,territorial_authority
) to '.cache/places.parquet' (format parquet);
