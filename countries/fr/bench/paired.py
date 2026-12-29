import json
import math
import sys
import collections


def label(x):
    if not x["answers"]:
        return "no_answer"
    a = x["answers"][0]
    if a["codes"]["commune"] != x["city"]:
        return "different_code"
    if a["match_level"] == "street":
        return "street_only"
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


first = json.load(open(sys.argv[1]))
second = json.load(open(sys.argv[2]))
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
