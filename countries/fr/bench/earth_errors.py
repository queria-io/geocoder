"""Aggregate exploratory error counts without exporting queries or locations."""

import json
import math
from collections import Counter, defaultdict

from earth_sources import root

groups = defaultdict(Counter)


def score(row):
    if not row["answers"]:
        return "none", math.inf
    ans = row["answers"][0]
    lat, target = map(math.radians, (ans["latitude"], row["lat"]))
    dx = math.radians(ans["longitude"] - row["lon"]) * math.cos((lat + target) / 2)
    return ans["coordinates_level"], math.floor(
        6371000 * math.hypot(dx, lat - target) + 0.5
    )


def load(file):
    return json.loads((root / file).read_text())


for ref, new in zip(load("addok.json"), load("results-current.json"), strict=True):
    if any(ref[k] != new[k] for k in ("city", "address", "lat", "lon")):
        raise ValueError("Misaligned rows")
    if new["method"] != "whole":
        continue
    level, error = score(new)
    other, baseline = score(ref)
    for group in (
        "all",
        new["dep"],
        new["kind"],
        str(new["small"]),
        "overseas" if new["dep"].startswith("97") else "mainland",
    ):
        g = groups[group]
        g["n"] += 1
        g["reader"] += error <= 100
        g["addok"] += baseline <= 100
        if error > 100:
            g["miss_" + level] += 1
            g["lost_" + level + "_to_" + other] += baseline <= 100
        if baseline > 100 >= error:
            g["won_" + level] += 1
        g["reader_far"] += 1000 < error < math.inf
        g["addok_far"] += 1000 < baseline < math.inf
print(json.dumps(groups, sort_keys=True, indent=2))
