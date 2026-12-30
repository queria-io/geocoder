-- Include competing typed roads only when a single civic prefix covers all of them.
create macro folded(s) as regexp_replace(lower(strip_accents(s)), '[^a-z0-9]', '', 'g');
create temp table road_context as
with pairs as (
 select distinct road_id, full_road_name, territorial_authority, suburb_locality
 from read_parquet(getvariable('points')) where address_lifecycle='Current'
), qualified as (
 select *, count(distinct road_id) over (
   partition by folded(full_road_name), folded(territorial_authority)
 ) > 1 as homonym
 from pairs join read_parquet(getvariable('roads')) using (road_id,full_road_name)
 where territorial_authority is not null and road_name_body is not null
)
select distinct 'tR'||folded(road_name_body)||':'||folded(territorial_authority) k,
 json_array(road_id,'road',full_road_name,if(homonym,coalesce(suburb_locality,''),null),null,territorial_authority,0,0)::varchar v
from qualified
qualify (count(distinct road_id) over (partition by k)=1 or length(folded(road_name_body)) >= 4)
 and bool_and(road_name_type is not null and road_name_suffix is null
              and starts_with(folded(full_road_name),folded(road_name_body))) over (partition by k);

create temp table locality_context as
with names as (
 select id,name,territorial_authority,
 unnest(string_split(additional_name,',')) label
 from read_parquet(getvariable('localities'))
), distinct_names as (
 select distinct id,name,territorial_authority, folded(label) alias_key
 from names where folded(label) <> '' and folded(name) <> folded(label)
)
select 'tL'||alias_key||':'||folded(territorial_authority) k,
 json_array(id,'locality','',name,null,territorial_authority,0,0)::varchar v
from distinct_names where territorial_authority is not null
qualify count(*) over (partition by k)=1;

insert into hints select * from road_context union all select * from locality_context;
