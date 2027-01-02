set geometry_always_xy=true;
-- Preserve address provenance when the only available reference is the blockface.
-- Index short streets separately for explicit street-level answers.
copy (
 with blocks as (
    select 'b|'||locality||'|'||s.label||'|'||p.street_no as k,
      json_array(p.id,p.street,p.csdname,p.street_no,p.latitude,p.longitude,p.postal_code,p.csduid,p.provider,p.city) as v
    from points p join names s on p.street=s.original join names t on p.csdname=t.original
    left join names a on p.city=a.original,
    unnest(list_distinct([t.label,a.label])) u(locality)
    where regexp_full_match(p.street_no,'[1-9][0-9]*[a-zA-Z]?')
 ), block_labels as (
    -- The primary suggestions omit streets with only blockface coordinates.
    select distinct 'u|'||split_part(k,'|',2)||'|'||left(split_part(k,'|',3),3) k,
           json_array(split_part(k,'|',3)) v
    from blocks where exists (select 1 from raw_register where region='MB')
 ), prefixes as (
    select * from block_labels qualify count(*) over(partition by k)<=64
 ), lines as (
    select fid,st_transform(st_geomfromwkb(wkb),'EPSG:4617','EPSG:4326',always_xy:=true) line,
      unnest([l_stname_c,r_stname_c]) street, unnest([l_placenam,r_placenam]) city
    from roads
 ), parts as (
    select 's|'||t.label||'|'||s.label k, fid, street,city,line, st_lineinterpolatepoint(line,0.5) mid
    from lines join names s on street=s.original join names t on city=t.original
    where st_geometrytype(line)='LINESTRING' and not st_isempty(line)
 ), bounds as (
    select k,min(st_xmin(line)) as x0,max(st_xmax(line)) as x1,
           min(st_ymin(line)) as y0,max(st_ymax(line)) as y1
    from parts group by k
 ), centers as (
    select k,json_array(fid,street,city,round(st_y(mid),6),round(st_x(mid),6)) v
    from parts join bounds using(k)
    where st_distance_sphere(st_point(x0,y0),st_point(x1,y1)) <= 1000
    qualify row_number() over(partition by k order by
      st_distance(mid,st_point((x0+x1)/2,(y0+y1)/2)),fid,street,city)=1
 )
 select k,v::varchar as v from (from blocks union all from centers union all from tails union all from prefixes)
 order by k,v
) to '.cache/entries.parquet' (format parquet,compression zstd);
