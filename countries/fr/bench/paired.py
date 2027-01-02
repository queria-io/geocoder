import collections
import json
import math
import sys
from pathlib import Path


def label(x):
    if not x["answers"]:
        return "no_answer"
    a = x["answers"][0]
    if a["codes"]["commune"] != x["city"]:
        return "different_code"
    if a["match_level"] != "address":
        return a["match_level"] + "_only"
    if dist(x) > 100:
        return "point_over100"
    return "point_close"


def dist(x):
    if not x["answers"]:
        return float("inf")
    a = x["answers"][0]
    return round(
        111194.927
        * math.hypot(
            x["lat"] - a["latitude"],
            (x["lon"] - a["longitude"])
            * math.cos(math.radians((x["lat"] + a["latitude"]) / 2)),
        )
    )


first = json.loads(Path(sys.argv[1]).read_text())
second = json.loads(Path(sys.argv[2]).read_text())
assert len(first) == len(second)
changes = collections.Counter()
for a, b in zip(first, second):
    assert a["address"] == b["address"]
    x, y = dist(a), dist(b)
    changes["closer" if y < x else "farther" if y > x else "same"] += 1
    if (x <= 100) != (y <= 100):
        changes["gained100" if y <= 100 else "lost100"] += 1
print(dict(changes))
print(collections.Counter(map(label, second)))
