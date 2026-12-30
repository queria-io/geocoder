"""Audit transitions by answer type across three replays of the same ordered rows."""

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path


def read(tag):
    with Path(".cache", tag + ".rows").open() as f:
        yield from map(json.loads, f)


def changes(original, previous, current):
    totals = defaultdict(Counter)
    for x, y, z in zip(read(original), read(previous), read(current), strict=True):
        if any(x[k] != y[k] or y[k] != z[k] for k in ("kind", "source", "region")):
            raise ValueError("Different cohorts")
        if not x["answered"] and y["street"]:
            record(
                totals[
                    "previous street retained"
                    if z["answered"]
                    else "previous street removed"
                ],
                y,
            )
        if y["answered"] != z["answered"]:
            record(
                totals["added" if z["answered"] else "removed"],
                z if z["answered"] else y,
            )
        elif y["answered"] and y["error"] != z["error"]:
            record(totals["moved from"], y)
            record(totals["moved to"], z)
    return totals


def record(target, row):
    target["n"] += 1
    target["within100"] += int(row["error"] <= 100)
    target["over1000"] += int(row["error"] > 1000)
    target["city"] += int(row["city"])
    target["street"] += int(row["street"])


if __name__ == "__main__":
    print(json.dumps(changes(*sys.argv[1:]), indent=2))
