"""Inspect large-number street estimates against the same BAN road, in aggregate only."""

import json
import sys
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "1GB"})
db.execute("""create table cases (i int, c varchar, z varchar, street varchar,
    x double, y double, old_x double, old_y double, new_x double, new_y double)""")
old, new = [json.loads(Path(p).read_text()) for p in sys.argv[1:]]
cases = []
for i, (a, b) in enumerate(zip(old, new, strict=True)):
    if any(a[k] != b[k] for k in ("address", "city", "lat", "lon")):
        raise ValueError("Unpaired inputs")
    if not a["answers"] or int(a["address"].split()[0]) < 5000:
        continue
    s = a["answers"][0]
    if s["match_level"] != "street":
        continue
    t = b["answers"][0]
    if (s["source"], s["codes"]) != (t["source"], t["codes"]):
        raise ValueError("Road changed")
    cases.append(
        (
            i,
            s["source"]["commune"],
            s["codes"]["postal_code"],
            s["source"]["way"],
            a["lon"],
            a["lat"],
            s["longitude"],
            s["latitude"],
            t["longitude"],
            t["latitude"],
        )
    )
if not cases:
    raise ValueError("No high-number streets")
db.executemany("insert into cases values (?,?,?,?,?,?,?,?,?,?)", cases)
db.execute("""create macro metres(x,y,u,v) as
  round(6371000 * sqrt(radians(y-v)**2 + (cos(radians((v+y)/2))*radians(x-u))**2))""")
db.execute("""create temp table roads as
 select i, metres(x,y,old_x,old_y) d0, metres(x,y,new_x,new_y) d1,
    count(*) n, min(metres(x,y,longitude,latitude)) nearest,
    max(metres(old_x,old_y,longitude,latitude)) radius
 from cases join read_parquet('.cache/points/*.parquet',union_by_name=true)
 on code_insee=c and code_postal=z and nom_voie=street group by all
""")
report = db.execute("""
select case when radius<=100 then 'compact' when radius<=250 then 'medium' else 'wide' end as extent,
 count(*) as cases, countif(n>64) as over_cap, countif(d0>100) as missed_before,
 countif(d1>100) as missed_after, countif(d1>100 and nearest<=100) as missed_near_point,
 countif(d1>100 and nearest>100) as missed_far_from_points,
 countif(d1<=100 and d0>100) as gained, countif(d1>100 and d0<=100) as lost
from roads group by all order by extent
""")
cols = [x[0] for x in report.description]
groups = [dict(zip(cols, r, strict=True)) for r in report.fetchall()]
if sum(r["cases"] for r in groups) != len(cases):
    raise ValueError("Unmatched street")
# Search neighbouring cells only for previously uncovered misses. In
# French DVF territory 0.005 degrees exceeds 100 m on either axis.
neighbours = db.execute("""
with cells as (
 select i,c,z,street,x,y, floor(x*200)+dx gx, floor(y*200)+dy gy
 from cases join roads using(i), range(-1,2) u(dx), range(-1,2) v(dy)
 where nearest>100 and d1>100
), hits as (
 select i, min(case when c=code_insee and nom_voie<>street then 1
                    when c=code_insee and nom_voie=street then 2
                    when c=code_insee then 3 else 4 end) kind
 from cells join read_parquet('.cache/points/*.parquet',union_by_name=true)
 on floor(longitude*200)=gx and floor(latitude*200)=gy
 where metres(x,y,longitude,latitude)<=100 group by i
)
select coalesce(kind,5),count(*) from roads left join hits using(i)
where nearest>100 and d1>100 group by all
""").fetchall()
names = [
    "different_label",
    "same_label_other_postcode",
    "unnamed",
    "other_commune_only",
    "none",
]
print(
    json.dumps({"groups": groups, "nearby": {names[k - 1]: n for k, n in neighbours}})
)
