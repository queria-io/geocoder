"""Count observations, without exporting any input, candidate or point coordinates."""

import collections
import json
import math
import sys
from pathlib import Path


def meters(x, a):
    scale = 6371000 * math.pi / 180
    return math.floor(
        0.5
        + scale
        * math.hypot(
            x["lat"] - a["latitude"],
            (x["lon"] - a["longitude"])
            * math.cos(math.radians((x["lat"] + a["latitude"]) / 2)),
        )
    )


def error(x):
    return meters(x, x["answers"][0]) if x["answers"] else math.inf


def classify(x):
    if not x["answers"]:
        return "missing"
    a = x["answers"][0]
    codes = {"97123": "97701", "97127": "97801"}
    actual = a["codes"]["commune"]
    if codes.get(actual, actual) != codes.get(x["city"], x["city"]):
        return "wrong_commune"
    if error(x) <= 100:
        return "within"
    if any(meters(x, y) <= 100 for y in x["answers"][1:]):
        return "ranking"
    if a.get("coordinates_level") == "interpolation":
        return "interpolation"
    if a.get("unmatched_suffix"):
        return "suffix"
    if (
        a["match_level"] == "street"
        and x["address"].split()[0].isdigit()
        and int(x["address"].split()[0]) >= 5000
    ):
        return "street_large_number"
    return ("relaxed_" if a.get("relaxed") else "") + a["match_level"]


a, b = [json.loads(Path(path).read_text()) for path in sys.argv[1:]]
if len(a) != len(b):
    raise ValueError("Different samples")
counts = collections.defaultdict(collections.Counter)
for x, y in zip(a, b):
    if any(x[k] != y[k] for k in ["address", "lat", "lon", "city"]):
        raise ValueError("Unpaired inputs")
    c = classify(y)
    counts["all"][c] += 1
    if error(y) > 1000 and y["answers"]:
        counts["over1km"][c] += 1
    if error(x) <= 100 < error(y):
        counts["lost"][c] += 1
    if error(y) <= 100 < error(x):
        counts["gained"][classify(x)] += 1
    if y["answers"] and y["answers"][0].get("unmatched_suffix"):
        counts["partial"]["suffix"] += 1
print(json.dumps(counts, sort_keys=True))
