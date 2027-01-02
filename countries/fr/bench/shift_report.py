"""Count top-result movements and error changes without exporting addresses."""

import json
import math
import sys
from pathlib import Path


def distance(row):
    answer = row["answers"][0]
    y1, y2 = map(math.radians, (row["lat"], answer["latitude"]))
    dx = math.radians(row["lon"] - answer["longitude"])
    return math.floor(0.5 + 6371000 * math.hypot(y1 - y2, dx * math.cos((y1 + y2) / 2)))


old, new = [json.loads(Path(p).read_text()) for p in sys.argv[1:]]
pairs = []
for a, b in zip(old, new, strict=True):
    if any(a[k] != b[k] for k in ("dep", "address", "city", "lat", "lon", "kind")):
        raise ValueError("Different samples")
    if bool(a["answers"]) != bool(b["answers"]):
        raise ValueError("Coverage changed")
    if a["answers"] and a["answers"][0] != b["answers"][0]:
        before, after = [
            {
                k: v
                for k, v in r["answers"][0].items()
                if k not in ("latitude", "longitude")
            }
            for r in (a, b)
        ]
        if before != after:
            raise ValueError("Non-coordinate change")
        pairs.append((distance(a), distance(b)))
print(
    json.dumps(
        {
            "n": len(old),
            "moved": len(pairs),
            "closer": sum(x > y for x, y in pairs),
            "farther": sum(x < y for x, y in pairs),
            "sum_error_change_m": sum(y - x for x, y in pairs),
            "net_within": {
                k: sum((y <= k) - (x <= k) for x, y in pairs)
                for k in (10, 25, 50, 100, 250, 1000)
            },
        }
    )
)
