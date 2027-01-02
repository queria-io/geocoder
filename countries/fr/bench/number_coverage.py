"""Development-only number availability around overseas parcel targets."""

import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

import duckdb

# This is a post-scoring diagnostic. Never use target coordinates during lookup.
rows = json.loads(Path(".cache/u/dev-locked.json").read_text())
db = duckdb.connect(config={"threads": 1, "memory_limit": "512MB"})


def distance(row, lat, lon):
    a = math.radians((lat + row["lat"]) / 2)
    return math.floor(
        0.5
        + 6371000
        * math.pi
        / 180
        * math.hypot(lat - row["lat"], (lon - row["lon"]) * math.cos(a))
    )


def number(s):
    m = re.match(r"[0-9]+", str(s))
    return int(m[0]) if m else None


counts = defaultdict(Counter)
for dep in ("971", "972", "973", "974"):
    points = defaultdict(list)
    files = [
        f".cache/points/{code}.parquet"
        for code in ([dep, "977", "978"] if dep == "971" else [dep])
    ]
    for city, n, lat, lon in db.execute(
        "select code_insee, numero, latitude, longitude from read_parquet(?) where numero is not null and latitude is not null and longitude is not null",
        [files],
    ).fetchall():
        points[city, number(n)].append((lat, lon))
    for row in rows:
        if row["dep"] != dep:
            continue
        top = next(iter(row["answers"]), {})
        if top and distance(row, top["latitude"], top["longitude"]) <= 100:
            continue
        city = {"97123": "97701", "97127": "97801"}.get(row["city"], row["city"])
        n = number(row["address"])
        if n is None:
            raise ValueError("Missing base number")
        size = "large" if n >= 5000 else "ordinary"
        level = top.get("match_level", "missing")
        candidates = points.get((city, n), [])
        close = sum(distance(row, a, b) <= 100 for a, b in candidates)
        for label in [size, dep + "/" + size, dep + "/" + size + "/" + level]:
            group = counts[label]
            group["misses"] += 1
            group["present"] += int(bool(candidates))
            group["within100"] += int(close > 0)
            group["uniqueWithin100"] += int(close > 0 and len(candidates) == 1)
print(json.dumps(counts, sort_keys=True, indent=2))
