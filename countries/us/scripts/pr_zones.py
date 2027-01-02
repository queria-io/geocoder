"""Join unadjusted Puerto Rico route samples to Census statistical areas."""

import csv

from download import root
from zcta_hints import areas, labels

with (root / "measures.csv").open() as f:
    rows = list(csv.DictReader(f))
points = [(i, float(r["lng"]), float(r["lat"])) for i, r in enumerate(rows)]
with areas() as reader, (root / "pr-zones.csv").open("w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=[*rows[0], "zcta"])
    w.writeheader()
    for i, zone in labels(points, reader):
        w.writerow(dict(rows[i], zcta=zone))
