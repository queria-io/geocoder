"""Audit new responses against rating-unit footprints after scoring."""
from collections import Counter
import json
import sys

from shapely import Point, Polygon
from aggregate import read, metres
from waimakariri import features, project

sample, old_path, new_path, area, folder = sys.argv[1:]
plots = {a["OBJECTID"]: Polygon(g[0]) for a, g in features(folder) if len(g) == 1}
counts = Counter()
for row, old, new in zip(read(sample), read(old_path), read(new_path), strict=True):
    if new == old or row["area"] != area:
        continue
    if old or not new:
        raise ValueError("Expected new responses only")
    poly = plots[row["id"]]
    hit = new[0]
    point = Point(project.transform(hit["longitude"], hit["latitude"], direction="INVERSE"))
    distance = metres(row, new)
    for label in ["all", "near" if distance <= 100 else "far" if distance > 1000 else "middle"]:
        counts[label] += 1
        counts[label + "-onplot"] += int(poly.covers(point))
        counts[label + "-25m"] += int(poly.distance(point) <= 25)
        counts[label + "-ambiguous"] += int(hit["ambiguous"])
print(json.dumps(counts, indent=2))
