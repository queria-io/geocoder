create macro cell(y,x) as 'g|' || floor(y*400)::int || '|' || floor(x*400)::int;
create macro coords(p) as json_array(round(st_y(p),6),round(st_x(p),6));
create table sides as
with lines as (
 select fid,st_transform(st_geomfromwkb(wkb),'EPSG:4617','EPSG:4326',always_xy:=true) line,
        unnest([l_stname_c,r_stname_c]) street,unnest([l_placenam,r_placenam]) city,
        unnest([l_hnumf,r_hnumf]) a,unnest([l_hnuml,r_hnuml]) b,unnest(['L','R']) side
 from roads
)
select s.label st,c.label town,street,city,a,b,
 json_array(fid,side,street,city,a,b,coords(st_startpoint(line)),
 coords(st_lineinterpolatepoint(line,0.5)),coords(st_endpoint(line))) v
from lines join names s on street=s.original join names c on city=c.original
where a>0 and b>0 and st_geometrytype(line)='LINESTRING' and not st_isempty(line);

create table sites as
select id,street,city,csdname,street_no,latitude,longitude,postal_code,csduid,provider,
 s.label st,c.label town,z.label alt
from points join names s on street=s.original join names c on csdname=c.original
left join names z on city=z.original
where regexp_full_match(street_no,'[0-9]+[a-zA-Z]?');

create view point_keys as
select st,unnest(list_distinct([town,alt])) locality,
 try_cast(regexp_extract(street_no,'^[0-9]+') as bigint)//100 band,
 json_array(id,street,csdname,upper(street_no),latitude,longitude,postal_code,csduid,provider,city) v
from sites;

copy (
 with suggestions as (
   select st,town,street,csdname city from sites group by all
   union select st,town,street,city from sides
 ), entries as (
   select 'p|'||locality||'|'||st||'|'||band k,v from point_keys where band is not null
   union all select 'r|'||town||'|'||st,v from sides
   union all select cell(latitude,longitude),json_array(id,street,csdname,upper(street_no),latitude,longitude,postal_code,csduid,provider,city) from sites
   union all select 'a|'||town||'|'||left(st,3),json_array(st,street,city) from suggestions
 )
 select k,v::varchar v from entries order by k,v
) to '.cache/entries.parquet' (format parquet,compression zstd);
