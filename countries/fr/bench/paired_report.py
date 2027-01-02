"""Pair samples, keeping denominator, fallback and clustered uncertainty visible."""

import collections
import json
import math
import random
import sys
from pathlib import Path


def dist(x):
    if not x["answers"]:
        return math.inf
    a = x["answers"][0]
    p, r = map(math.radians, (x["lat"], a["latitude"]))
    d = math.radians(x["lon"] - a["longitude"])
    return math.floor(0.5 + 6371000 * math.hypot(p - r, d * math.cos((p + r) / 2)))


a, b = [json.loads(Path(file).read_text()) for file in sys.argv[1:3]]
cap = int(sys.argv[3])


def select(rows):
    counts = collections.Counter()
    result = []
    for x in rows:
        counts[x["dep"]] += 1
        if counts[x["dep"]] <= cap:
            result.append(x)
    return result


a, b = select(a), select(b)
if not a or len(a) != len(b):
    raise ValueError("Different sample sizes")
groups = collections.defaultdict(list)
pairs = collections.Counter()
for x, y in zip(a, b):
    if any(x[k] != y[k] for k in ["dep", "city", "address", "lat", "lon", "kind"]):
        raise ValueError("Different samples")
    old, new = dist(x) <= 100, dist(y) <= 100
    pairs[
        "both"
        if old and new
        else "reference_only"
        if old
        else "reader_only"
        if new
        else "neither"
    ] += 1
    groups[x["city"]].append(int(new) - int(old))
rng = random.Random(20261229)
clusters = [(sum(g), len(g)) for g in groups.values()]
draws = []
for _ in range(2000):
    sample = rng.choices(clusters, k=len(clusters))
    draws.append(sum(x for x, n in sample) / sum(n for x, n in sample))
draws.sort()
print(
    json.dumps(
        dict(
            pairs=pairs,
            municipalities=len(groups),
            ci95=[draws[49], draws[1949]],
            n=len(a),
        )
    )
)
