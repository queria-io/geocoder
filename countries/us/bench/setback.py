"""Measure signed centerline offsets using existing NAD rooftop rows only."""

import sys
import csv, json, math, statistics
from pathlib import Path
import duckdb
from shapely.geometry import LineString, Point

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 1})
offsets = []
adaptive = "--length" in sys.argv
bands = [[] for _ in range(5)]
excluded = {"FL", "NY", "MI", "CA"} if adaptive else {"FL"}
divisor = 32 if adaptive else 1024
for r in csv.DictReader(open(".cache/states.csv")):
    st, code = r["st"], r["state_code"]
    if st in excluded or not Path(f".cache/points/st={st}").exists():
        continue
    db.execute(f"""create or replace temp table p as
    select id,upper(street) street,zip,try_cast(house as integer) n,lat::double lat,lng::double lng
    from '.cache/points/st={st}/*.parquet' where hash(id)%{divisor}=0
    and placement='Structure - Rooftop' and regexp_full_match(house,'[0-9]+')
    and coalesce(upper(lifecycle),'') not in ('RETIRED','INACTIVE','DELETED')""")
    if not db.sql("select count(*) from p").fetchall()[0][0]:
        continue
    matches = db.sql(f"""select r.id,line,p.lat,p.lng from '.cache/roads/{code}*.parquet' r
     join p on p.street=upper(r.street) and p.zip=r.zip
     where n between least(a::bigint,b::bigint) and greatest(a::bigint,b::bigint)
     and parity=if(n%2=0,'E','O')
     qualify count(*) over(partition by p.id)=1""").fetchall()
    for ident, line, lat, lng in matches:
        scale = 111195 * math.cos(math.radians(lat))
        path = LineString(
            [((x - lng) * scale, (y - lat) * 111195) for x, y in json.loads(line)]
        )
        origin = Point(0, 0)
        pos = path.project(origin)
        if not 0 < pos < path.length:
            continue
        a = path.interpolate(max(pos - 1, 0))
        b = path.interpolate(pos + 1)
        cross = a.x * b.y - a.y * b.x
        offsets.append(
            path.distance(origin) * (1 if (ident.endswith("L")) == (cross > 0) else -1)
        )
        if adaptive:
            bands[sum(path.length >= m for m in (100, 200, 400, 800))].append(
                offsets[-1]
            )
if adaptive:
    for b in bands:
        print(
            len(b),
            round(statistics.median(b), 2),
            round(sum(x > 0 for x in b) / len(b), 3),
        )
print(
    "Rooftops, median signed setback (m), fraction on expected side",
    len(offsets),
    statistics.median(offsets),
    sum(v > 0 for v in offsets) / len(offsets),
)
