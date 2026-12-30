"""Report empty street groups after municipal supplementation, by municipality."""

import os
from pathlib import Path
import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "3GB"})
db.read_parquet(
    [str(Path(os.environ["BE_DATA"]) / (r + ".parquet")) for r in ("bru", "vlg", "wal")]
).create_view("raw")
db.execute("""
create temp table empty as
with sites as (
select distinct region_code r,municipality_id m,street_id t,postcode z,house_number h,
coalesce(municipality_name_fr,municipality_name_de,municipality_name_nl) city,
region_code||':'||municipality_id||':'||street_id||':'||postcode id
from raw where status='current' and not coalesce(latitude between 49 and 52 and longitude between 2 and 7,false)),
points as (select substr(k,2) id from '.cache/entries.parquet' where starts_with(k,'p')),
roads as (select substr(k,2) id,unnest(from_json(v,'[{"h":"VARCHAR"}]')).h h from '.cache/entries.parquet' where starts_with(k,'r'))
select s.*, exists(from points p where split_part(p.id,':',1)=s.r and split_part(p.id,':',2)=s.m and split_part(p.id,':',3)=s.t) other_zone,
exists(from roads b where b.id=s.id and b.h=s.h) has_road
from sites s anti join points using(id)
""")
db.execute("""
copy (
select r region,m municipality,min(city) city,count(distinct id) empty_groups,count(*) sites,
count(*) filter(other_zone) other_postcode,count(*) filter(has_road) road_sites,
count(*) filter(not has_road) remaining,
count(*) filter(not has_road and not other_zone) isolated
from empty group by r,m order by remaining desc,m
) to '.cache/no-points.csv' (header)
""")

# Withhold one postal section at a time, keeping municipality and street fixed.
# Restrict to two immediate same-parity anchors within a single other section.
db.execute("""
create temp table anchors as
with blocks as (select substr(k,2) id, v from '.cache/entries.parquet'
               where starts_with(k,'pBE-WAL:')),
multi as (select *,left(id,length(id)-5) street from blocks
          qualify count(*) over(partition by left(id,length(id)-5))>1
          or left(id,length(id)-5) in (select left(id,length(id)-5) from empty where other_zone)),
expanded as (select id,street,unnest(from_json(v,'[{"h":"VARCHAR","y":"INTEGER","x":"INTEGER"}]')) p from multi)
select id,street,p.h::int h,p.y/1e5 y,p.x/1e5 x from expanded
where regexp_full_match(p.h,'[1-9][0-9]{0,5}')
""")
db.execute("""
create temp table trials as
with test as (
 select 'withheld' panel,* from anchors
 union all
 select 'missing',id,left(id,length(id)-5),h::int,null,null from empty
 where other_zone and not has_road and regexp_full_match(h,'[1-9][0-9]{0,5}')
), pairs as (
 select a.panel,a.id,a.h,a.y,a.x,(b.y+c.y)/2 est_y,(b.x+c.x)/2 est_x,
  111195*sqrt((b.y-c.y)^2+((b.x-c.x)*cos(radians((b.y+c.y)/2)))^2) span
 from test a join anchors b on a.street=b.street and a.id<>b.id and a.h=b.h+2
 join anchors c on b.id=c.id and a.h=c.h-2
 qualify count(*) over(partition by a.panel,a.id,a.h)=1
)
select *,111195*sqrt((y-est_y)^2+((x-est_x)*cos(radians((y+est_y)/2)))^2) error_m from pairs
""")
for limit in [None, 200]:
    print(
        limit,
        db.execute(
            """
    select panel,count(*),count(distinct id),median(error_m),countif(error_m<=100),countif(error_m>1000)
    from trials where (? is null or span between 0.00001 and ?) group by panel order by panel
    """,
            [limit, limit],
        ).fetchall(),
    )

# Verify every embedded anchor against the actual point block. The target
# section must have no point block, and road-backed numbers take precedence.
pairs = db.execute("""
with embedded as (
 select substr(k,2) id,unnest(from_json(v,
 '[{"h":"VARCHAR","anchor_zone":"VARCHAR","anchors":[{"a":"VARCHAR","h":"VARCHAR","y":"INTEGER","x":"INTEGER"}]}]')) p
 from '.cache/entries.parquet' where starts_with(k,'x')),
refs as (
 select id,p.h h,left(id,length(id)-4)||p.anchor_zone ref,unnest(p.anchors) pt from embedded
), known as (
 select substr(k,2) id,unnest(from_json(v,'[{"a":"VARCHAR","h":"VARCHAR","y":"INTEGER","x":"INTEGER"}]')) pt
 from '.cache/entries.parquet' where substr(k,2) in (select ref from refs) and starts_with(k,'p'))
select count(*),count(distinct (r.id,r.h)),countif(e.id is not null and not e.has_road and r.id<>r.ref
 and k.id is not null and abs(r.pt.h::int-r.h::int)=2),
count(distinct (r.id,r.h,r.pt.h))
from refs r left join known k on r.ref=k.id and r.pt=k.pt left join empty e on r.id=e.id and r.h=e.h
""").fetchall()[0]
print("anchors, targets, verified, distinct", pairs)
assert pairs[0] == pairs[1] * 2 == pairs[2] == pairs[3]

# A private performance panel for the exact branch that can incur a third read.
db.execute("""
copy (
select u.address
from read_json_auto('.cache/unlocated.json') u
join empty e on u.region_code=e.r and u.municipality_id=e.m and u.street_id=e.t
and u.postcode=e.z and u.house_number=e.h
where e.other_zone and not e.has_road and u.address is not null
order by md5(e.id||'/'||e.h)
) to '.cache/cross-postal.json' (format json,array true)
""")
