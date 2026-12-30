-- Use one building reference per location and postal locality. Unit addresses
-- share a location. The lowest source address ID is a deterministic witness.
with source as (
 select loc_guid, addr_guid, bg_latitude latitude, bg_longitude longitude,
   mail_postal_code postal_code, csd_code csduid, 'StatCan NAR 202612' provider,
   concat(civic_no, civic_no_suffix) street_no,
   case when region = 'QC'
     then concat_ws(' ', official_street_type, official_street_name, official_street_dir)
     else concat_ws(' ', official_street_name, official_street_type, official_street_dir)
   end street,
   coalesce(csd_eng_name,csd_fre_name) csdname, mail_mun_name city
 from civic
 where bg_latitude is not null and bg_longitude is not null
   and official_street_name is not null and civic_no is not null
)
select min(addr_guid) id, latitude, longitude, postal_code, csduid, provider,
       street_no, street, csdname, city
from source
group by loc_guid, latitude, longitude, postal_code, csduid, provider, street_no, street, csdname, city
