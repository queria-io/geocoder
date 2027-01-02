-- Store the four extremal point IDs per street. A missing street must not
-- contribute to its own locality estimate, even indirectly through bounds.
create or replace temp table extents as
with eligible as (
select norm(municipio) city, norm(poblacion) place, cod_postal zip,
 ine_mun, id_pob, municipio, poblacion, norm(nombre_via) street,
 round(latitude*1e6)::int y, round(longitude*1e6)::int x, id_porpk
from p where tipo='Portal' and id_pob is not null and cod_postal is not null
 and cod_postal<>'00000' and norm(poblacion)<>'' and norm(poblacion)<>norm(municipio)
 and norm(nombre_via)<>'')
select city,place,zip,ine_mun,id_pob,municipio,poblacion,street,
 min(y) ymin,max(y) ymax,min(x) xmin,max(x) xmax,
 arg_min(id_porpk,(y,id_porpk)) south,arg_min(id_porpk,(-y,id_porpk)) north,
 arg_min(id_porpk,(x,id_porpk)) west,arg_min(id_porpk,(-x,id_porpk)) east,
 count(*) n
from eligible group by all;
create or replace view entries as
select 'l:'||city||'::@'||zip||':'||place k,
 json_array(min(municipio),min(ine_mun),min(poblacion),min(id_pob),
 list(json_array(street,ymin,ymax,xmin,xmax,south,north,west,east,n) order by street))::varchar v
from extents group by city,place,zip
having count(distinct (ine_mun,id_pob))=1 and count(*)<=128;
