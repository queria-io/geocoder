-- Match a numbered provincial route to successive survey lines. A north/south
-- segment crosses two x edges. An east/west segment crosses two y edges.
create temp table highways as
with src as (
  select fid,upper(l_stname_c) label,
    st_transform(st_geomfromwkb(wkb),'EPSG:4617','EPSG:4326',always_xy:=true) line
  from roads
)
select fid,regexp_extract(label,'[0-9]+') route,line
from src where regexp_full_match(label,'(PROVINCIAL TRUNK )?[0-9]+ (ROAD|HIGHWAY)');

create temp table crossings as
with hits as (
  select route,fid,axis,u,v,ids1,ids2,st_intersection(edge,line) pt
  from links join highways on st_intersects(edge,line)
)
select *,if(axis='x',v,u) mile from hits where st_geometrytype(pt)='POINT';

copy (
 with spans as (
  select a.route,a.axis,a.mile,a.pt p,b.pt q,a.fid f1,b.fid f2,
    list_concat(a.ids1,a.ids2) first_ids,list_concat(b.ids1,b.ids2) last_ids
  from crossings a join crossings b on a.route=b.route and a.axis=b.axis and a.mile+1=b.mile
  where st_distance_sphere(a.pt,b.pt) between 1200 and 2250
 ), oriented as (
  select *,if(axis='x' or mile>=0,mile,-mile-1) cross_mile,
    axis='y' and mile<0 backwards,st_makeline(p,q) edge from spans
 ), borders as (
  select fid,locality,st_geomfromwkb(wkb) area from mun where locality is not null
 )
 select distinct 'h|'||route||'|'||cross_mile k,
    json_array(locality,fid,round(st_y(p),7),round(st_x(p),7),round(st_y(q),7),round(st_x(q),7),
      first_ids,last_ids,backwards,f1,f2)::varchar v
 from oriented join borders on st_intersects(edge,area)
 order by k,v
) to '.cache/highways.parquet' (format parquet,compression zstd);
copy (select k,vdata as v from '.cache/grid.parquet'
      union all select k,v from '.cache/highways.parquet' order by k,v)
to '.cache/entries.parquet' (format parquet,compression zstd);
