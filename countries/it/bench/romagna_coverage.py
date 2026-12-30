"""Report per-town coverage and boundary discrepancies. No address output."""
import csv
from collections import defaultdict
import sys
from pathlib import Path

import duckdb
from pyproj import Transformer
import shapely

sys.path.insert(0,"scripts")
from data import boundaries
from romagna import VIEWS

cache = Path(".cache")
db = duckdb.connect(config={"memory_limit":"1GB","threads":2})
census = {c:totals for c,*totals in db.execute("""
    select lpad(pro_com,6,'0'),sum(pop21),sum(abi21),sum(edi21)
    from '.cache/localita.parquet' where cod_reg=8 group by 1
""").fetchall()}
towns = {c:(name,g) for c,name,_,reg,g in boundaries() if reg==8}
project = Transformer.from_crs(4326,32632,always_xy=True)
out = csv.writer(sys.stdout,lineterminator="\n")
out.writerow(["source","code","municipality","population","dwellings","buildings","points",
              "addresses","per_dwelling","per_building","outside","outside_100m","max_m"])
for view,(_, codes,_) in VIEWS.items():
    rows = defaultdict(list)
    with (cache/(view+".csv")).open(newline="") as f:
        for row in csv.DictReader(f):
            rows[row["code"]].append(row)
    if set(rows)!=set(codes.values()):
        raise ValueError("Coverage mismatch")
    for c,group in sorted(rows.items()):
        pop,homes,buildings = census[c]
        name,g = towns[c]
        xy = [project.transform(float(r["lon"]),float(r["lat"])) for r in group]
        d = shapely.distance(shapely.points(xy),g)
        unique = len({(r["street"],r["num"],r["suffix"]) for r in group})
        out.writerow([view,c,name,pop,homes,buildings,len(group),unique,
                      len(group)/homes,len(group)/buildings,sum(d>0),sum(d>100),round(max(d),2)])
