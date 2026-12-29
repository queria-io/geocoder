{{ config(materialized='external',location='.cache/names.parquet',format='parquet') }}
with places as (
 select USPS st, GEOID id, regexp_replace(NAME,' (city|town|borough|CDP|village|municipality|zona urbana|comunidad)$','') city
 from read_csv('.cache/gaz.txt',delim='|',all_varchar=true)
)
select city||', '||st as name, st, id, 'place' as kind from places
union all
select GEOID, null, GEOID, 'zcta' from read_csv('.cache/zcta.txt',delim='|',all_varchar=true)
