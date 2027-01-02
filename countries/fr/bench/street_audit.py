"""Inspect large-number street estimates against the same BAN road, in aggregate only."""

import json
import re
import sys
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "1GB"})
db.execute("""create table cases (i int, c varchar, z varchar, street varchar,
    query_way varchar, x double, y double, old_x double, old_y double, new_x double, new_y double)""")
if len(sys.argv) not in (3, 4) or (len(sys.argv) == 4 and sys.argv[3] != "--history"):
    raise SystemExit("Expected OLD NEW [--history]")
old, new = [json.loads(Path(p).read_text()) for p in sys.argv[1:3]]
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
            re.split(r" \d{5} ", a["address"], maxsplit=1)[0].partition(" ")[2],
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
db.executemany("insert into cases values (?,?,?,?,?,?,?,?,?,?,?)", cases)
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
db.execute(Path("macros/keys.sql").read_text())
db.execute("""create temp table nearby as
with cells as (
 select i,c,z,street,query_way,x,y, floor(x*200)+dx gx, floor(y*200)+dy gy
 from cases join roads using(i), range(-1,2) u(dx), range(-1,2) v(dy)
 where nearest>100 and d1>100
)
select i,c,street,query_way,code_insee,nom_voie,nom_afnor,alias,nom_ld,numero,rep,longitude,latitude,id
 from cells join read_parquet('.cache/points/*.parquet',union_by_name=true)
 on floor(longitude*200)=gx and floor(latitude*200)=gy
 where metres(x,y,longitude,latitude)<=100""")
neighbours = db.execute("""
with hits as (
 select i, min(case when c=code_insee and nom_voie<>street then 1
                    when c=code_insee and nom_voie=street then 2
                    when c=code_insee then 3 else 4 end) kind
 from nearby group by i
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
# Compare both the original query and the chosen road. A different
# street label or a BAN alias does not by itself prove a rename.
db.execute(r"""create macro body(s) as trim(regexp_replace(
 regexp_replace(norm(s),'^(rue|rte|route|che|chemin|imp|impasse|av|avenue|lot|lotissement|res|residence|ld|lieu dit|ham|hameau|bd|boulevard) ',''),
 '^(de la|des|du|de|le|la|les|l|d) ',''))""")
db.execute("""create temp table ranked as with labels as (
 select i, body(query_way) q,body(street) s,body(nom_voie) v,body(nom_afnor) f,
    norm(street) original,norm(nom_voie) other,
    list_transform(string_split(alias,';'),lambda x:body(x)) aliases,
    list_transform(string_split(nom_ld,';'),lambda x:body(x)) places
 from nearby where c=code_insee and nom_voie<>street
)
 select i, min(case when original=other then 1
    when length(v)>=4 and v in (q,s) or length(f)>=4 and f in (q,s) then 2
    when (length(q)>=4 and list_contains(aliases,q)) or (length(s)>=4 and list_contains(aliases,s)) then 3
    when (length(q)>=4 and list_contains(places,q)) or (length(s)>=4 and list_contains(places,s)) then 4
    else 5 end) tag from labels group by i
""")
tags = db.execute("select tag,count(*) from ranked group by tag").fetchall()
kinds = ["normalized", "shared_body", "alias", "locality", "unresolved"]
counts = {names[k - 1]: n for k, n in neighbours}
assert sum(n for _, n in tags) == counts.get("different_label", 0)
result = {
    "groups": groups,
    "nearby": counts,
    "labels": {kinds[k - 1]: n for k, n in tags},
}
if len(sys.argv) == 4:
    # Do not infer a formal rename from proximity. Look for continuity
    # of the address number or road identifier at a co-located point.
    root = Path(".cache/legacy/points")
    required = {old[row[0]]["dep"] for row in cases}
    if required - {p.stem for p in root.glob("*.parquet")}:
        raise ValueError("Incomplete historical snapshot")
    db.execute("""create temp table history as
    with candidates as (
      select i, c, street, query_way, label, lat, lng, road, num, suffix
      from cases join ranked using(i) join read_parquet('.cache/legacy/points/*.parquet')
      on c=commune
      where tag=5 and metres(x,y,lng,lat)<=100
    )
    select * from candidates where norm(label) in (norm(street),norm(query_way))""")
    histories = db.execute("""
    with links as (
      select i, min(case
       when metres(lng,lat,longitude,latitude)<=10 and upper(road)=upper(split_part(id,'_',1)||'_'||split_part(id,'_',2)) then 1
       when metres(lng,lat,longitude,latitude)<=10 and num=numero and norm(coalesce(suffix,''))=norm(coalesce(rep,'')) then 2
       when metres(lng,lat,longitude,latitude)<=10 then 3
       else 4 end) category
      from history join nearby using(i,c) where c=code_insee and nearby.street<>nom_voie
      and norm(label)<>norm(nom_voie) group by i
    )
    select coalesce(category,5),count(*) from ranked left join links using(i) where tag=5 group by all
    """).fetchall()
    keys = [
        "road_id",
        "same_number",
        "position_only",
        "within_100m_only",
        "no_evidence",
    ]
    result["unresolved_history"] = {keys[k - 1]: n for k, n in histories}
    assert sum(result["unresolved_history"].values()) == result["labels"].get(
        "unresolved", 0
    )
print(json.dumps(result))
