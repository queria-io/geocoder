with selected as (
  select address_detail_pid as id, address_default_geocode_pid as geocode,
    geocode_type_code as type, source_sha256 as sha,
    region, postcode, latitude, longitude,
    coalesce(alias_principal='P',false) as principal,
    concat(flat_number_prefix,flat_number,flat_number_suffix) as unit_id,
    concat(number_first_prefix,number_first,number_first_suffix) as first_id,
    concat(number_last_prefix,number_last,number_last_suffix) as last_id,
    street_name, street_type_code, street_suffix_code, locality_name
  from read_parquet($paths)
  where latitude between -55 and -8 and longitude between 95 and 169
    and number_first is not null and level_number is null
    and street_name is not null and locality_name is not null
    and try_cast(confidence as integer) >= 0
    and (flat_type_code is null or flat_number is not null)
)
select id, geocode, type, sha, region, postcode, latitude, longitude, principal,
  concat_ws(' ', concat(if(unit_id='', '', unit_id || '/'),first_id,
    if(last_id='', '', '-' || last_id)), street_name, street_type_code,
    street_suffix_code,locality_name,region,postcode) as address
from selected
