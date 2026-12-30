-- Keep separate settlements distinct even if the normalized labels collide.
create or replace view entries as
select 'l:'||norm(municipio)||':'||norm(poblacion)||':'||norm(nombre_via) k,
  json_array(municipio,ine_mun,tipo_vial,nombre_via,tipo,
    list(json_array(coalesce(numero,'')||coalesce(extension,''),cod_postal,
      round(latitude*1e6)::int,round(longitude*1e6)::int,id_porpk) order by id_porpk),
    poblacion,id_pob)::varchar v
from p
where tipo='Portal' and norm(poblacion)<>'' and norm(poblacion)<>norm(municipio)
  and nombre_via is not null
group by municipio,ine_mun,tipo_vial,nombre_via,tipo,poblacion,id_pob;
