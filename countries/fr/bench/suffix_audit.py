"""Audit base-number fallback decisions without emitting individual addresses."""

import json
import math
import sys
from pathlib import Path


def distance(row, hit):
    lat, other = math.radians(row["lat"]), math.radians(hit["latitude"])
    x = math.radians(row["lon"] - hit["longitude"]) * math.cos((lat + other) / 2)
    return math.floor(0.5 + 6371000 * math.hypot(lat - other, x))


before, after = [json.loads(Path(p).read_text()) for p in sys.argv[1:]]
cases = []
for a, b in zip(before, after, strict=True):
    if any(a[k] != b[k] for k in ("address", "city", "lat", "lon", "kind", "dep")):
        raise ValueError("Unpaired inputs")
    if not b["answers"] or "suffix_rows" not in b["answers"][0]["source"]:
        continue
    x, y = a["answers"][0], b["answers"][0]
    if (
        x["match_level"] != "street"
        or y["coordinates_level"] != "street"
        or y["source"].get("id")
    ):
        raise ValueError("Unexpected precision change")
    cases.append((distance(a, x), distance(b, y), len(y["source"]["suffix_rows"])))


def report(rows):
    return {
        "count": len(rows),
        "thresholds": {
            t: {
                "gained": sum(y <= t < x for x, y, _ in rows),
                "lost": sum(x <= t < y for x, y, _ in rows),
            }
            for t in (10, 25, 50, 100, 250, 1000)
        },
    }


print(
    json.dumps(
        {
            "all": report(cases),
            "single": report([r for r in cases if r[2] == 1]),
            "multiple": report([r for r in cases if r[2] > 1]),
        }
    )
)
