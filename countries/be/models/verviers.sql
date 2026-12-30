-- Keep only one-to-one matches on the full civic label and postal zone.
create temp table additions as
with city as (
 select code_posta z, lower(trim(nfc_normalize(adresse))) label,
 split_part(geo_point_2d,',',1)::double cy, split_part(geo_point_2d,',',2)::double cx,
 source_row, source_sha256
 from verviers
 qualify count(*) over(partition by z,lower(trim(nfc_normalize(adresse))))=1
), registry as (
 select municipality_id, street_id, postcode z, house_number h,
 lower(trim(nfc_normalize(streetname_fr||' '||house_number))) label,
 arg_min(address_id,(box_number is not null,address_id)) ref,
 count(*) filter(latitude between 49 and 52 and longitude between 2 and 7) located
 from raw where status='current' and region_code='BE-WAL' and municipality_name_fr='Verviers'
 and street_id is not null and house_number is not null
 group by all
), unique_sites as (
 select * from registry qualify count(*) over(partition by z,label)=1
)
select 'BE-WAL:'||u.municipality_id||':'||u.street_id||':'||u.z id,
 u.h,'verviers:'||c.source_row||':'||c.source_sha256||':'||u.ref a,
 region_code r,o.municipality_id m,u.z,
 streetname_fr sf,streetname_nl sn,streetname_de sd,
 municipality_name_fr cf,municipality_name_nl cn,municipality_name_de cd,
 postname_fr pf,postname_nl pn,
 round(c.cy*100000)::int y,round(c.cx*100000)::int x
from unique_sites u join city c using(z,label)
join raw o on o.address_id=u.ref and o.region_code='BE-WAL'
where u.located=0 and c.cy between 49 and 52 and c.cx between 2 and 7;
