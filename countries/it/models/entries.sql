create macro norm(t) as trim(regexp_replace(strip_accents(lower(t)),'[^a-z0-9]+',' ','g'));
create table places as from read_csv('.cache/places.csv',types={'code':'VARCHAR','id':'VARCHAR'});
create table labels as
select code,city,province,region,coalesce(x,lon) as lon, coalesce(y,lat) as lat,
if(id is null,'istat','localita') as source,coalesce(id,code) as id
from cities left join (from places where seat=1) using(code);
create macro rowdata(lvl,src,rid,xcoord,ycoord,st,num,zip) as
json_array(lvl,code,city,province,region,src,rid,round(xcoord,7),round(ycoord,7),st,num,zip)::varchar;
-- In part of the Lodi export 93 dominates even the first civic numbers.
-- Keep all raw observations but withhold this ambiguous value where it is modal.
create table lodi_review as
with frequencies as (
    select code,num,count(*) as n from points
    where source='lombardy' and starts_with(id,'8vuy-6e5d:')
    group by code,num
)
select code from frequencies group by code having max(n) filter (num='93')=max(n);
create table usable as
select p.*,city,province,region,norm(street) as road,concat_ws('/',num,nullif(ltrim(suffix,'/'),'')) as civic
from (
    select p.* replace (coalesce(a.current_code,p.code) as code)
    from points p left join reassigned a on p.source='ascot' and p.id=a.id
) p join (select code,city,province,region from cities) using(code)
where not (p.source='lombardy' and starts_with(p.id,'8vuy-6e5d:') and p.num='93'
           and p.code in (select code from lodi_review))
and region<>getvariable('omit') and num is not null and num not in ('0','-1') and length(norm(street))>0;
copy (select region,source,count(*) as indexed,count(distinct code) as municipalities,
count(distinct (code,road,civic)) as distinct_civics from usable group by all order by region,source)
to '.cache/indexed.csv' (header);
-- Retain Parma's alternate order and mirror the reader's Piazza expansion.
-- Keep aliases out of physical point counts and the reverse grid.
create temp table alternate as
select u.* replace (p.nomevia as street, norm(p.nomevia) as road)
from usable u join '.cache/parma.parquet' p using(source,id)
where u.road<>norm(p.nomevia)
union all
select * replace ('Piazza '||substr(street,7) as street, 'piazza '||substr(road,7) as road)
from usable where starts_with(lower(street),'p.zza ') and starts_with(road,'p zza ');
create view road_points as from usable union all from alternate;
create table streets as
-- Sum in fixed point before division. Parallel floating sums can move the
-- selected street access when two observations are nearly equidistant.
with centers as (
    select code, road, sum(lon::decimal(18,15))/count(*) as cx,
           sum(lat::decimal(18,15))/count(*) as cy
    from road_points group by all
)
select 's:'||code||':'||road as k,
arg_min(rowdata('street',source,id,lon,lat,street,'',null),
struct_pack(distance:=((lon-cx)*0.72)^2+(lat-cy)^2,provider:=source,ref:=id)) as v
from road_points join centers using(code,road) group by code,road;
-- Official names without road geometry keep the ISTAT seat and its provenance.
insert into streets
select 's:'||code||':'||norm(classe_toponimo||' '||nome_toponimo),
       rowdata('street','brescia',codice_toponimo||':'||id,lon,lat,
               classe_toponimo||' '||nome_toponimo,'',null)
from '.cache/brescia.parquet' join labels using(code)
where source='localita';
insert into streets
select 's:'||code||':'||norm(street),
       rowdata('street','genova',road_id||':'||id,lon,lat,street,'',null)
from (select distinct code,street,road_id from '.cache/genova.parquet')
join labels using(code) where source='localita';
-- Carry negative lookup evidence on the municipality rows already read.
-- Include street-only registers and terminal numbers promoted to civic keys.
create table scoped_labels as
with roads as (
    select substr(k,3,6) as code,
           bool_or(starts_with(substr(k,10)||' ','loc ')) as literal,
           bool_or(starts_with(substr(k,10)||' ','localita ')) as expanded
    from streets group by 1
), names as (
    select code,bool_or(regexp_matches(norm(name),'[0-9]')) as numbered
    from places group by 1
)
select labels.*,struct_pack(
    streets := roads.code is not null,
    literal := coalesce(literal,false),
    expanded := coalesce(expanded,false),
    places := names.code is not null,
    numbered := coalesce(numbered,false)
) as coverage
from labels left join roads using(code) left join names using(code);
-- Slot 12 is reserved for boundary rings. Older readers ignore the tail.
create macro town(code,city,province,region,source,id,lon,lat,zip,coverage) as
json_array('municipality',code,city,province,region,source,id,round(lon,7),round(lat,7),'','',zip,null,coverage)::varchar;
create table directory as
select distinct 'c:'||norm(alias) k,town(code,city,province,region,source,id,lon,lat,null,coverage) v
from (select *,unnest(list_prepend(city,string_split(city,'/'))) as alias from scoped_labels)
union all
select 'c:reggio emilia',town(code,'Reggio Emilia',province,region,source,id,lon,lat,null,coverage)
from scoped_labels where code='035033'
union all
select 'l:'||code||':'||norm(name),rowdata('locality','localita',id,x,y,name,'',null)
from places join cities using(code);
create table civic as
select 'a:'||code||':'||road||' '||replace(norm(civic),' ','') k,
rowdata('address',source,id,lon,lat,street,civic,cap) v,
floor(lon*1000)::int as gx,floor(lat*1000)::int as gy
from usable;
copy (
select * from directory
union all from read_csv('.cache/boundaries.csv',header=true,all_varchar=true)
union all from streets
union all select distinct 'z:'||cap,town(code,city,province,region,source,id,lon,lat,cap,coverage)
from scoped_labels join (select distinct code,cap from usable where regexp_full_match(cap,'[0-9]{5}')) using(code)
union all select 't:'||substr(k,3,7)||substr(k,10,6),v from streets
-- A final numeric token may belong to the official street name.
union all select 'a:'||substr(k,3),v from streets where regexp_matches(k,' [0-9]+$')
union all select k,v from civic
-- Only the publisher can associate an access with a named district.
union all
select 'd:'||u.code||':'||u.road||' '||norm(u.civic)||':'||norm(p.localita),
       rowdata('address',source,id,lon,lat,street,civic,cap)
from road_points u join (
    select source,id,localita from '.cache/palermo.parquet' where length(norm(localita))>0
    union all
    select source,id,sobborgo from '.cache/trento.parquet' join cities using(code)
    where tipo_num='principale' and norm(sobborgo)<>norm(city)
) p using(source,id)
union all select 'a:'||code||':'||road||' '||replace(norm(civic),' ',''),
rowdata('address',source,id,lon,lat,street,civic,cap) from alternate
union all select 'p:'||substr(k,3,3),v from directory where starts_with(k,'c:')
union all select 'g:'||floor(lon*10)::int||':'||floor(lat*10)::int,
rowdata('municipality',source,id,lon,lat,'','',null) from labels
union all select 'r:'||gx||':'||gy,v from civic
) to '.cache/entries.parquet' (format parquet);
