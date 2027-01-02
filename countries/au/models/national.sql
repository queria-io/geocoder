-- Keep the release PID and the source's geocode description. The derived
-- distribution has no ADDRESS_DEFAULT_GEOCODE_PID.
with eligible as (
  select nullif(regexp_extract(flat_number,'^([A-Z ]+) [A-Z0-9]+$',1),'') as unit_type,
    /* linked */ gnaf_pid, state, postcode, latitude, longitude, geocode_type,
    concat_ws(' ',concat_ws('/',regexp_extract(flat_number,'([A-Z0-9]+)$',1),
       concat_ws('-',number_first,number_last)),street_name,street_type,
       street_suffix,locality_name) as label
  from read_parquet($paths)
  where confidence >= 0 and level_number is null and street_name is not null
    and locality_name is not null and latitude between -55 and -8 and longitude between 95 and 169
    and regexp_full_match(number_first,'[A-Z]?[0-9]+[A-Z]?')
    and (number_last is null or regexp_full_match(number_last,'[A-Z]?[0-9]+[A-Z]?'))
    and (flat_number is null or regexp_full_match(flat_number,'([A-Z ]+ )?[A-Z0-9]*[0-9][A-Z0-9]*'))
), projected as (
  select label, latitude, longitude, geocode_type,
    json_array(gnaf_pid,state,postcode,latitude,longitude,geocode_type,
      concat_ws(' ',label,state,postcode),unit_type,/* parent */ false)::varchar as v,
    regexp_replace(trim(regexp_replace(translate(upper(label), '.,''’','  '),
      '\s*([/-])\s*','\1','g')), '\s+', ' ', 'g') as cleaned
  from eligible
), keys as (
  select v, unnest([
    'P:' || left(/* normalized */ cleaned,12),
    case when geocode_type not in ('LOCALITY','STREET LOCALITY','GAP GEOCODE')
      then 'G:' || floor(latitude*1000)::bigint || ':' || floor(longitude*1000)::bigint end
  ]) as k from projected
)
select k,v from keys where k is not null
