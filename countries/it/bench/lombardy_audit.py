"""Compare source rows with ISTAT polygons. Distances use UTM zone 32N."""
import csv
import sys
import json
from collections import defaultdict
import shapely
from pyproj import Transformer

sys.path.insert(0, "scripts")
from data import boundaries
from sources import cache, lombardy

groups = defaultdict(list)
with (cache/"lombardy.csv").open(newline="") as f:
    for row in csv.DictReader(f):
        groups[row["code"]].append(row)

project = Transformer.from_crs(4326,32632,always_xy=True)
polygons = {code:g for code,_,_,region,g in boundaries() if region == 3}
result = {}
views = {spec["code"]: view for view,spec in lombardy.items()}
unassigned = groups.pop("",[])
if len(unassigned)!=21 or any(not r["id"].startswith("8vuy-6e5d:") for r in unassigned):
    raise ValueError("Review unassigned Lodi rows")
result["8vuy-6e5d/unassigned"] = dict(rows=len(unassigned))
for code in groups:
    if code.startswith("098"):
        views[code] = "8vuy-6e5d/"+code
if sum(len(rows) for code,rows in groups.items() if code not in views)!=32071:
    raise ValueError("Unexpected Valle Sabbia coverage")
for code in sorted(groups):
    view = views.get(code, "kakt-jtas/"+code)
    rows = groups[code]
    points = [(float(r["lon"]),float(r["lat"])) for r in rows if r["lon"]]
    x,y = project.transform(*zip(*points))
    distances = shapely.distance(polygons[code],shapely.points(x,y))
    n = sum(r["num"] not in ("","0","-1") and bool(r["lon"] and r["street"]) for r in rows)
    result[view] = dict(code=code,rows=len(rows),numbered=n,missing=len(rows)-len(points),
                        distinct_coordinates=len(set(points)),outside=int(sum(distances>0)),
                        outside_100m=int(sum(distances>100)),max_m=round(float(max(distances)),2))
    if (view in lombardy and len(rows)!=lombardy[view]["rows"]) or len(rows)>=50000 or not n:
        raise ValueError("Check coverage for "+view)
print(json.dumps(result,indent=2))
