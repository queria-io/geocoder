create or replace macro norm(s) as trim(regexp_replace(
    strip_accents(replace(lower(s),'ñ','nxxn')), '[^a-z0-9]+', ' ', 'g'));
create or replace table streets as
with groups as (
select municipio,ine_mun,tipo_vial,nombre_via,tipo,
  to_json(list(json_array(coalesce(numero,'')||coalesce(extension,''),cod_postal,
    round(latitude*1e6)::int,round(longitude*1e6)::int,id_porpk)
    order by id_porpk)) as points
from p where nombre_via is not null and municipio is not null
group by all)
select norm(municipio) city,norm(nombre_via) street,
json_array(municipio,ine_mun,tipo_vial,nombre_via,tipo,points)::varchar payload
from groups;
create or replace view entries as
select 's:'||city||':'||street k,payload v from streets
union all
select 'z:'||cod_postal,to_json(list(distinct norm(municipio) order by norm(municipio)))::varchar
from (select distinct cod_postal,municipio from p where cod_postal is not null and municipio is not null) group by cod_postal
union all
select 'a:'||city||':'||left(street,3),to_json(list(distinct street order by street))::varchar
from streets group by city,left(street,3)
union all
select 'm:'||norm(alias),to_json(list(distinct norm(municipio) order by norm(municipio)))::varchar
from (select municipio,unnest(string_split(municipio,'/')) as alias from (select distinct municipio from p where contains(municipio,'/'))) group by norm(alias);
