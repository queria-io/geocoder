-- Half-mile positions of quarter-section centres. Sections snake from SE.
create temp table quarters as
with indexed as (
 select *, (section_no-1)//6 as j,(section_no-1)%6 as i
 from dls where section_no between 1 and 36 and township>0 and range_no>0
   and quarter_code in ('NE','NW','SE','SW')
), cells as (
 select fid, 2*(if(meridian='E1',6*(range_no-1),-6*range_no)+if(j%2=0,5-i,i))
              + if(right(quarter_code,1)='E',1,0) as x,
        2*(6*(township-1)+j)+if(left(quarter_code,1)='N',1,0) as y,
        st_transform(st_point(easting,northing),'EPSG:3857','EPSG:4326',always_xy:=true) pt
 from indexed
)
select * from cells qualify count(*) over(partition by x,y)=1;

-- A corner sits between four quarter centres. Keep all source identifiers.
create temp table corners as
select floor((x+1)/2)::int as u, floor((y+1)/2)::int as v,
 st_point(avg(st_x(pt) order by fid),avg(st_y(pt) order by fid)) pt,list(fid order by fid) ids
from quarters group by u,v having count(*)=4;

-- Allow either municipality when a road runs along a boundary.
create temp table links as
select a.u,a.v, if(b.u=a.u,'y','x') axis,a.pt start_pt,b.pt end_pt,a.ids ids1,b.ids ids2,
 st_makeline(a.pt,b.pt) edge
from corners a cross join (values (1,0),(0,1)) offset_by(dx,dy) join corners b on b.u=a.u+dx and b.v=a.v+dy
where st_distance_sphere(a.pt,b.pt) between 1200 and 2000;

copy (with borders as (
 select fid,locality,st_geomfromwkb(wkb) area from mun where locality is not null
)
select 'd|'||axis||'|'||u||'|'||v k,
 json_array(locality,fid,round(st_y(start_pt),7),round(st_x(start_pt),7),
 round(st_y(end_pt),7),round(st_x(end_pt),7),ids1,ids2)::varchar vdata
from links join borders on st_intersects(edge,area)
order by k,vdata) to '.cache/grid.parquet' (format parquet,compression zstd);
copy (select k,vdata as v from '.cache/grid.parquet' order by k,vdata)
to '.cache/entries.parquet' (format parquet,compression zstd);
