-- Keep the source tables separate. Reorder only grammatical particles.
create temp table labelled as
with names as (
  select *,regexp_extract(nvia,'\(([^()]*)\)$',1) particle from src_vias
)
select *,case when particle in ('LA','DEL','EL','DE','DE LA','LOS','LAS','DE LOS','DE LAS','DO','DA','DE L''','DELS','DE LES','A','LES','L''','D''','DAS','O','DOS','ELS')
  then trim(left(nvia,length(nvia)-length(particle)-2)) else nvia end base_name
from names;
create temp table road_points as
 select * from read_csv('.cache/ine/roads.csv',header=true,types={'code':'VARCHAR','cusec':'VARCHAR'});
create temp table border_points as
 select * from read_csv('.cache/ine/borders.csv',header=true,types={'neighbor':'VARCHAR'});
create temp table entries as
select 'i:'||t.cpos||':'||norm(v.base_name) k,
 json_array(s.nmun,s.cusec,v.tvia,v.nvia,t.tinum::int,t.ein::int,t.esn::int,
 round(s.latitude*1e6)::int,round(s.longitude*1e6)::int,s.radius_m,t.row_id,v.row_id,
 case when r.id_vial is not null then json_array('road',r.lat,r.lon,r.radius,r.id_vial)
      when b.opposite is not null then json_array('border',b.lat,b.lon,b.radius,b.opposite,b.neighbor)
 end)::varchar v
from src_tram t join labelled v using(ine_mun,cvia)
join src_sections s on s.cusec=t.ine_mun||t.dist||t.secc
left join road_points r on r.code=t.ine_mun||t.cvia and r.cusec=s.cusec
left join border_points b on b.tram=t.row_id
where t.tinum in ('1','2') and t.cein is null and t.cesn is null
and t.cpos <> '00000' and t.cpsvia='00000' and t.lsecc is null
and norm(v.base_name) <> '' and t.ein::int>0;
