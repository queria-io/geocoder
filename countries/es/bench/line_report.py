"""Compare two versions of a local development panel, retaining aggregates only."""

import json
import sys
from collections import defaultdict
from changes import changes
from score import score

provinces = {"04", "11", "14", "18", "21", "23", "29", "41"}


def report(refs, previous, current):
    groups = defaultdict(list)
    for a, b, c in zip(refs, previous, current, strict=True):
        if not a["id"] == b["id"] == c["id"]:
            raise ValueError("Input order changed")
        items = c["results"]
        region = "andalucia" if a["ine_mun"][:2] in provinces else "outside"
        level = items[0]["coordinates_level"] if items else "missing"
        keys = ["all", region, level]
        if not b["results"] and items:
            keys.extend(["new", "new_" + level])
        for key in keys:
            groups[key].append((a, b, c))
    out = {}
    for name, rows in groups.items():
        a, b, c = zip(*rows)
        out[name] = dict(
            before=score([(x, y["results"]) for x, y in zip(a, b)]),
            after=score([(x, y["results"]) for x, y in zip(a, c)]),
            paired=changes(a, b, c),
        )
    return out


if __name__ == "__main__":
    print(json.dumps(report(*(json.load(open(p)) for p in sys.argv[1:])), indent=2))
