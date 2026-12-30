-- Counts include numbered addresses. Never turn an ordinary street with a
-- single unnumbered outbuilding into a named site.
create temp table labels as
select address_key id, building_key building, postal_code pc,
       postal_office_fin town, postal_office_swe stad, municipality_number mun,
       unnest(list_distinct([address_name_fin,address_name_swe])) street,
       number_part_of_address_number is null and subdivision_letter_of_address_number is null
       and number_part_of_address_number2 is null and subdivision_letter_of_address_number2 is null bare,
       latitude lat, longitude lng
from delivery
where regexp_full_match(postal_code,'[0-9]{5}') and postal_code <> '00000';

create temp table names as
with keyed as (
  select *, 'n:' || norm(street) || ':' || pc as k from labels
), counted as (
  select *, count(*) over(partition by k) occurrences from keyed
)
select k,to_json([id,street,null,pc,town,stad,mun,lat::varchar,lng::varchar])::varchar v
from counted
where occurrences=1 and bare and building is not null and mun is not null
and regexp_matches(norm(street),'[a-zåäö]') and not regexp_matches(street,'[0-9]')
and norm(street) not in ('pl','pb','pobox','postilokero','postbox')
and lat between 59 and 71 and lng between 19 and 32;

copy (
  select k,v from '.cache/directories/entries.parquet'
  union all select k,v from names
  union all
  select 'p:' || postinumeroalue, to_json([fid,nimi,namn])::varchar
  from '.cache/paavo.parquet'
  order by k,v
) to '.cache/directories/supplement.parquet' (format parquet, compression zstd);
