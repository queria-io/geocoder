-- Keep the source tables separate. Reorder only grammatical particles.
create or replace macro norm(s) as trim(regexp_replace(
    strip_accents(replace(lower(s),'ñ','nxxn')), '[^a-z0-9]+', ' ', 'g'));
create temp table labelled as
with names as (
  select *,regexp_extract(nvia,'\(([^()]*)\)$',1) particle from src_vias
)
select *,case when particle in ('LA','DEL','EL','DE','DE LA','LOS','LAS','DE LOS','DE LAS','DO','DA','DE L''','DELS','DE LES','A','LES','L''','D''','DAS','O','DOS','ELS')
  then trim(left(nvia,length(nvia)-length(particle)-2)) else nvia end base_name
from names;
create temp table entries as
select 'i:'||t.cpos||':'||norm(v.base_name) k,
 json_array(s.nmun,s.cusec,v.tvia,v.nvia,t.tinum::int,t.ein::int,t.esn::int,
 round(s.latitude*1e6)::int,round(s.longitude*1e6)::int,s.radius_m,t.row_id,v.row_id)::varchar v
from src_tram t join labelled v using(ine_mun,cvia)
join src_sections s on s.cusec=t.ine_mun||t.dist||t.secc
where t.tinum in ('1','2') and t.cein is null and t.cesn is null
and t.cpos <> '00000' and t.cpsvia='00000' and t.lsecc is null
and norm(v.base_name) <> '' and t.ein::int>0;
