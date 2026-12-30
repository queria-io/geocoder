"""Development diagnostic only. No supplemental addresses enter the index."""

import collections
import json
import math
import re
from pathlib import Path

import duckdb

cache = Path(".cache")
db = duckdb.connect(config={"memory_limit": "1GB", "threads": 2})
streets = collections.defaultdict(list)
for street, n, zip_code, y, x, suffix in db.sql("""
select street, try_cast(house as int), plz, lat, lon, suffix
from '.cache/HH.parquet'
""").fetchall():
    streets[street, n].append((zip_code, y, x, suffix))


def single(street, n):
    group = streets.get((street, n), [])
    return group[0] if len(group) == 1 and not group[0][3] else None


def bracket(street, n, sign, step, width):
    for delta in range(step, width + 1, step):
        key = n + sign * delta
        if (street, key) in streets:
            return delta, single(street, key)
    return None, None


def predict(street, number, step, width):
    if not number.isdigit():
        if step:
            return
        base = single(street, int(re.match(r"\d+", number)[0]))
        if base:
            return base[1:3]
        return
    n = int(number)
    if not step or (street, n) in streets:
        return
    i, a = bracket(street, n, -1, step, width)
    j, b = bracket(street, n, 1, step, width)
    if not a or not b or not a[0] or a[0] != b[0]:
        return
    if distance(a[1:3], b[1:3]) > 120:
        return
    return [a[k] + (b[k] - a[k]) * i / (i + j) for k in (1, 2)]


def distance(a, b):
    return math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 67000)


data = json.loads((cache / "front-new-dev.json").read_text())
keys = json.loads((cache / "variant-dev-base-plain.ids").read_text())
for step, width in [(0, 0), (2, 4), (2, 6), (2, 8), (1, 4)]:
    errors = []
    for row, key in zip(data, keys, strict=True):
        if key:
            continue
        point = predict(row["street"], row["number"], step, width)
        if point:
            errors.append(distance(point, (row["lat"], row["lon"])))
    print(
        step,
        width,
        len(errors),
        sum(d <= 100 for d in errors),
        round(max(errors, default=0)),
    )
