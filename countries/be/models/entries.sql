create macro fold(s) as regexp_replace(replace(lower(strip_accents(s)),'ß','ss'),'[^a-z0-9]','','g');
create temp table sites as
select region_code||':'||municipality_id||':'||street_id||':'||postcode as id,
house_number as h, arg_min(address_id, (box_number is not null,address_id)) as a
from raw where status='current' and latitude between 49 and 52 and longitude between 2 and 7
and house_number is not null and street_id is not null and postcode is not null
group by all;
create temp table points as
select id,h,a,region_code as r,municipality_id as m,postcode as z,
streetname_fr as sf,streetname_nl as sn,streetname_de as sd,
municipality_name_fr as cf,municipality_name_nl as cn,municipality_name_de as cd,
postname_fr as pf,postname_nl as pn,
round(latitude*100000)::int as y,round(longitude*100000)::int as x
from sites join raw on address_id=a and region_code=left(id,6);
-- Supplemental sites
create temp table catalog as
select id,r,m,z,sf,sn,sd,cf,cn,cd,pf,pn from points group by all
union
-- Keep the names of current streets even when no site can supply coordinates.
select region_code||':'||municipality_id||':'||street_id||':'||postcode,
region_code,municipality_id,postcode,streetname_fr,streetname_nl,streetname_de,
municipality_name_fr,municipality_name_nl,municipality_name_de,postname_fr,postname_nl
from raw where status='current' and street_id is not null and postcode is not null
and municipality_id is not null and not coalesce(latitude between 49 and 52 and longitude between 2 and 7,false);
-- Keep alternatives local to their official street and postal assignment.
-- An empty postal section may be bracketed by two sites on the same
-- official street. Restrict this to registered targets, never arbitrary gaps.
create temp table vacant as
select distinct region_code||':'||municipality_id||':'||street_id||':'||postcode id,
       house_number h
from raw where region_code='BE-WAL' and status='current'
and regexp_full_match(house_number,'[1-9][0-9]{0,5}')
and not coalesce(latitude between 49 and 52 and longitude between 2 and 7,false);
create temp table missing as
select v.*,left(v.id,length(v.id)-5) street from vacant v
anti join (select distinct id from points where r='BE-WAL') p using(id)
anti join estimates e using(id,h)
where v.id is not null;
create temp table adjacent as
select p.*,left(p.id,length(p.id)-5) street from points p
where r='BE-WAL' and left(p.id,length(p.id)-5) in (select street from missing);
create temp table postal_pairs as
select m.id,m.h,l.z anchor_zone,
       [struct_pack(h:=l.h,a:=l.a,y:=l.y,x:=l.x),struct_pack(h:=u.h,a:=u.a,y:=u.y,x:=u.x)] anchors
from missing m
join adjacent l on m.street=l.street and l.h=(m.h::int-2)::varchar
join adjacent u on l.id=u.id and u.h=(m.h::int+2)::varchar
where not exists (from adjacent a where a.street=m.street and a.h=m.h)
qualify count(*) over(partition by m.id,m.h)=1;
create temp table locality as
with labels as (
 select region_code||':'||city_no||':'||street_no||':'||postal_id id, source_row,
 unnest(case when region_code='BE-VLG' and contains(postal_nl,'/')
             then string_split(postal_nl,'/')
             when region_code='BE-WAL' then [citypart_fr,citypart_de]
             else [] end) as label
 from postal where not without_addresses
)
select id,source_row as sr,list(distinct fold(label) order by fold(label)) as aliases
from labels join catalog using(id)
where fold(label)!='' and not list_contains([fold(cf),fold(cn),fold(cd),fold(pn),fold(pf)],fold(label))
group by id,source_row;
-- Non-null only when no point block exists. Keep the optional key list
-- separate from the interpolated positions so name hits stay small.
create temp table empty_groups as
select e.id, coalesce(list(p.h order by p.h) filter(p.h is not null), []::varchar[]) pair_targets
from (select distinct id from catalog anti join points using(id)) e
left join postal_pairs p using(id) group by e.id;
create temp table names as
select distinct unnest([fold(sf),fold(sn),fold(sd)]) as s, *,
 id in (select id from estimates) as road from catalog left join locality using(id) left join empty_groups using(id);
copy (
select 'n'||s as k, to_json(list(
 case when pair_targets is null then to_json(struct_pack(id,r,m,z,sf,sn,sd,cf,cn,cd,pf,pn,road,aliases,sr))
 else to_json(struct_pack(id,r,m,z,sf,sn,sd,cf,cn,cd,pf,pn,road,aliases,sr,pair_targets)) end
 order by id,sf,sn,sd,cf,cn,cd,pf,pn))::varchar as v
from names where s!='' group by s
union all
select 'x'||id,to_json(list(struct_pack(h,anchor_zone,anchors) order by h))::varchar from postal_pairs group by id
union all
select 'r'||id, to_json(list(struct_pack(h,a,y,x,source_row,source_sha256,side,fallback) order by h,a))::varchar
from estimates group by id
union all
select 'p'||id, to_json(list(struct_pack(h,a,y,x) order by h,a))::varchar from points group by id
union all
select 'g'||(y//500)||':'||(x//500),
 to_json(list(struct_pack(id,h,a,y,x) order by id,h,a))::varchar
from points group by y//500,x//500
union all
select 's'||id,to_json(list(struct_pack(id,r,m,z,sf,sn,sd,cf,cn,cd,pf,pn) order by sf,sn,sd,cf,cn,cd,pf,pn))::varchar
from catalog group by id
union all
select 'a'||left(s,4),to_json(list(distinct s order by s))::varchar
from names where length(s)>=4 group by left(s,4)
) to '.cache/unsorted.parquet' (format parquet,compression zstd);

-- Parallel aggregation may finish regions in any order. Canonicalize the SDB input.
set threads=1;
set preserve_insertion_order=true;
copy (select * from '.cache/unsorted.parquet' order by k)
to '.cache/entries.parquet' (format parquet,compression zstd);
