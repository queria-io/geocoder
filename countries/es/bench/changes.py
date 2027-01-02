"""Compare local first-result errors without writing any address data."""

import json
import sys
from collections import Counter
from score import distance


def error(ref, row):
    if ref["id"] != row["id"]:
        raise ValueError("Prediction order changed")
    return distance(ref, row["results"][0]) if row["results"] else None


def changes(refs, before, after):
    totals = Counter()
    for ref, a, b in zip(refs, before, after, strict=True):
        x, y = error(ref, a), error(ref, b)
        totals["rows"] += 1
        totals["changed_first"] += a["results"][:1] != b["results"][:1]
        totals["gained_answer"] += x is None and y is not None
        totals["lost_answer"] += x is not None and y is None
        if x is None or y is None:
            continue
        for threshold in (10, 25, 50, 100, 250, 1000):
            totals[f"gained_{threshold}"] += y <= threshold < x
            totals[f"lost_{threshold}"] += x <= threshold < y
        if b["results"][0]["coordinates_level"] == "interpolation":
            totals["estimated"] += 1
            totals["estimate_within100"] += y <= 100
            totals["estimate_over1000"] += y > 1000
            totals["estimate_multiple_results"] += len(b["results"]) > 1
    return totals


if __name__ == "__main__":
    print(json.dumps(changes(*(json.load(open(p)) for p in sys.argv[1:])), indent=2))
