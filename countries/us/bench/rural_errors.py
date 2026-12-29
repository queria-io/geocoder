"""Separate access distance from along-road error on the development panel."""

from collections import Counter, defaultdict
import json, math
from pathlib import Path
import duckdb
from shapely.geometry import Point, LineString

root = Path(".cache")
rows = json.loads((root / "rural-dev.json").read_text())
predicted = json.loads((root / "rural-dev-v1").read_text())
db = duckdb.connect(config={"memory_limit": "1GB", "threads": 1})
failed = defaultdict(list)
counts = Counter()
for r, p in zip(rows, predicted, strict=True):
    assert r["id"] == p["id"]
    if not p["hits"]:
        counts["unanswered"] += 1
        continue
    top = p["hits"][0]
    if top["error"] <= 100:
        counts["within"] += 1
    elif any(x["error"] <= 100 for x in p["hits"]):
        counts["recoverable tie"] += 1
    else:
        failed[top["id"]].append(r)
# Multiple ADDRFEAT ranges can refer to the same side. Use the closest
# geometry on the selected ID so the distance is a conservative bound.
lines = defaultdict(set)
for ident, line in db.execute(
    """select id,line from '.cache/roads/26*.parquet'
 where id in (select unnest(?))""",
    [list(failed)],
).fetchall():
    lines[ident].add(line)
for ident, group in failed.items():
    for r in group:
        scale = 111195 * math.cos(math.radians(r["lat"]))
        distance = min(
            LineString(
                [
                    ((x - r["lng"]) * scale, (y - r["lat"]) * 111195)
                    for x, y in json.loads(line)
                ]
            ).distance(Point(0, 0))
            for line in lines[ident]
        )
        counts[
            "selected side within 137m"
            if distance <= 137
            else "selected side beyond 137m"
        ] += 1
assert sum(counts.values()) == len(rows)
print(counts)
