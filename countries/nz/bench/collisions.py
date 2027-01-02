"""Register-only name collisions. Generate every member of each sampled group."""
import sys
from collections import Counter
import duckdb
from waimakariri import save

db = duckdb.connect(config={"memory_limit": "3GB", "threads": 2})
db.read_parquet(sys.argv[1]).create_view("register")
db.execute("""
create temporary table sites as
select address_id id, territorial_authority area, suburb_locality locality,
       full_address_number num, full_road_name road, latitude lat, longitude lon
from register where address_lifecycle='Current'
and territorial_authority is not null and full_address_number is not null
and full_road_name is not null
""")
db.execute("""
create temporary table collisions as
select num,road,area,count(*) n,count(distinct locality) names,
       md5(to_json([num,road,area,'nz-l1'])) token
from sites group by num,road,area having count(*)>1
""")
print(db.execute("""select count(*), sum(n), count(distinct area),countif(names=n),
sum(n) filter (where names=n), sum(least(n,3)), sum(least(n,5))
from collisions""").fetchone())
rows = db.execute("""
with sample as (
 select * from collisions
 qualify row_number() over(partition by area order by token)<=40
)
select s.*,token,n,names from sites s join sample using(num,road,area)
order by token,id
""").fetchall()
plain, named = [], []
for i, area, locality, number, road, lat, lon, token, n, count in rows:
    t = dict(id=i, area=area, lat=lat, lon=lon, source="AIMS", group=token,
             kind="distinct" if count == n else "shared_or_missing")
    plain.append(dict(t, address=f"{number} {road}, {area}"))
    if locality:
        named.append(dict(t, address=f"{number} {road}, {locality}, {area}"))
for name, data in (("plain", plain), ("named", named)):
    groups = Counter(t["address"] for t in data)
    print(name, len(groups), sum(min(n, 3) for n in groups.values()),
          sum(min(n, 5) for n in groups.values()))
    save(name, data)
