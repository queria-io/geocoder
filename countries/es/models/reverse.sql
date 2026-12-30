-- Grid width 0.002 degrees. A radius of 150 m fits the 3 by 3 neighbourhood in Spain.
create or replace view entries as
select 'r:'||floor(latitude*500)::int||':'||floor(longitude*500)::int k,
to_json(list(json_array(municipio,ine_mun,tipo_vial,nombre_via,tipo,
json_array(coalesce(numero,'')||coalesce(extension,''),cod_postal,round(latitude*1e6)::int,round(longitude*1e6)::int,id_porpk))
order by id_porpk))::varchar v
from p where tipo='Portal' and nombre_via is not null and municipio is not null
group by 1;
