-- CUN encodes the four entity digits, one intervening digit and two nucleus digits.
-- Refuse conflicting CUNs and require exact names and a TRAM postcode.
create temp table units as
select ine_mun,ine_mun||left(cun,4)||right(cun,2) codigoine,cpos,min(row_id) tram
from '.cache/ine/tram.parquet'
where cpos<>'00000' and regexp_full_match(cun,'[0-9]{7}')
group by all having count(distinct cun)=1;
create temp table gazetteer as
select 'i:@'||u.cpos||':'||norm(g.nombre) k,
  json_array(m.nombre,g.nombre,g.codigoine,g.tipo,
    round(g.latitud_etrs89_regcan95*1e6)::int,round(g.longitud_etrs89_regcan95*1e6)::int,
    g.origencoor,u.tram)::varchar v
from units u join '.cache/ngmep/entidades.parquet' g using(codigoine)
join '.cache/ngmep/entidades.parquet' m on m.codigoine=u.ine_mun||'000000' and m.tipo='Municipio'
where g.tipo in ('Capital de municipio','Otras entidades','Diseminado')
and g.suprimida_ine=0 and g.discrepante_ine=0
and g.origencoor not in ('No disponible','En estudio')
and norm(g.nombre)<>'' and norm(g.nombre)<>norm(m.nombre);
