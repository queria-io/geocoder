"""Check coordinate hypotheses against DBGT access positions without joining addresses."""
import csv
import json
import statistics
from pathlib import Path

import duckdb
from pyproj import Transformer
import shapely

cache = Path(".cache")
db = duckdb.connect(config={"memory_limit":"1GB"})
rows = db.execute("""select geometry::blob from '.cache/acc_pc_acc_pc_pos-108033.parquet'
                     where is_valid""").fetchall()
access = shapely.from_wkb([bytes(r[0]) for r in rows])
with (cache/"5nty-g6dv.csv").open(newline="") as f:
    civic = shapely.points([(float(r["coordinate_x"]),float(r["coordinatey"]))
                            for r in csv.DictReader(f)])


def to_utm(points, source):
    transform = Transformer.from_crs(source,32632,always_xy=True)
    return shapely.transform(points,transform.transform,interleaved=False)


targets = to_utm(access,4326)
tree = shapely.STRtree(targets)
report = dict(civics=len(civic),accesses=len(targets))
for source in (32632,7791,23032):
    points = to_utm(civic,source)
    distances = sorted(shapely.distance(points,targets[tree.nearest(points)]))
    report[str(source)] = dict(median_m=statistics.median(distances),
                               p95_m=distances[int(.95*len(points))],
                               within_1m=int(sum(d<=1 for d in distances)),
                               beyond_100m=int(sum(d>100 for d in distances)))
print(json.dumps(report,indent=2))
