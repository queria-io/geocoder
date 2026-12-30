"""Conservative limits for a deterministic coordinate per literal residential input."""

import json
import sys
from collections import Counter, defaultdict
from math import asin, cos, radians, sin, sqrt
from pathlib import Path


def metres(a, b):
    y1, x1 = a
    y2, x2 = b
    h = sin((y1 - y2) / 2) ** 2 + cos(y1) * cos(y2) * sin((x1 - x2) / 2) ** 2
    return 12742000 * asin(sqrt(min(h, 1)))


def bounds(rows):
    groups = defaultdict(list)
    for row in rows:
        groups[row["street"] + " " + row["house_number"]].append(row)
    wrong = 0
    failures = {100: 0, 1000: 0}
    for group in groups.values():
        if len(group) == 1:
            continue
        codes = Counter(r["local_government_code"] for r in group)
        wrong += len(group) - max(codes.values())
        points = [(radians(r["latitude"]), radians(r["longitude"])) for r in group]
        distances = [[metres(a, b) for b in points] for a in points]
        for radius in failures:
            # All labels covered by one radius-r disk must be within 2r of
            # each other. The largest neighbourhood is an upper bound only.
            # Allow half a metre per label for rounding in the shared scorer.
            best = max(sum(d <= 2 * (radius + 0.5) for d in ds) for ds in distances)
            failures[radius] += len(group) - best
    return {
        "n": len(rows),
        "literal_keys": len(groups),
        "municipality_misses_min": wrong,
        "over_or_missing_min": failures,
    }


if __name__ == "__main__":
    for panel in sys.argv[1:]:
        rows = json.loads(Path(f".cache/{panel}.json").read_text())
        print(json.dumps({"panel": panel, **bounds(rows)}))
