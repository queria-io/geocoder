create macro norm(s) as regexp_replace(lower(nfc_normalize(s)), '[^a-z0-9åäöšžéüáčđŋŧ-]', '', 'g');
copy (
 with points as (
   select *, unnest(list_distinct([street_fi,street_sv])) street
   from read_parquet(['.cache/directories/espoo.parquet','.cache/directories/vantaa.parquet'])
   where regexp_full_match(house,'[0-9]+[A-Za-z]?(-[0-9]+[A-Za-z]?)?')
 )
 select distinct 'd:'||municipality||':'||norm(street)||':'||norm(house) k,
 to_json([agency,source_key,street,house,municipality,latitude::varchar,longitude::varchar])::varchar v
 from points where norm(street)<>''
) to '.cache/directories/entries.parquet' (format parquet);
