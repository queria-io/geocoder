"""Test whether cross-release civic qualifier enrichment is justified."""
from collections import Counter, defaultdict
import csv
import json
import math
from pathlib import Path
from pyproj import Transformer

cache = Path(".cache")
project = Transformer.from_crs(4326,32632,always_xy=True)
valley = defaultdict(list)


def fields(row):
    return tuple(row[k].strip().upper() for k in ("comune","classe_top","descrizion","numero"))


for offset in (0,50000):
    with (cache/f"valle{offset}").open(newline="") as f:
        for row in csv.DictReader(f):
            valley[fields(row)].append((float(row["point_x"]),float(row["point_y"]),row["subalterno"]))

results = {}
for view,spec in json.loads(Path("lombardy.json").read_text()).items():
    if spec["code"] not in json.loads(Path("valle.json").read_text()).values():
        continue
    counts = Counter()
    with (cache/(view+".csv")).open(newline="") as f:
        for row in csv.DictReader(f):
            if int(row["numero"]) == 0:
                continue
            counts["numbered"] += 1
            east,north = project.transform(*map(float,row["point"][7:-1].split()))
            # A centimetre allows for different coordinate serialization precision.
            hits = [s for x,y,s in valley[fields(row)] if math.hypot(x-east,y-north)<0.01]
            if len(hits) == 1:
                counts["unique"] += 1
                if "subalterno" in row:
                    counts["compared"] += 1
                    counts["conflict"] += int(row["subalterno"] != hits[0])
                else:
                    counts["possible_fill"] += int(bool(hits[0]))
    results[view] = counts
print(json.dumps(results,indent=2))
