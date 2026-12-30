"""Count failure classes and paired changes without logging addresses."""

import json, sys
from collections import Counter
from score import distance


def bucket(row, response):
    results = response["results"]
    if not results:
        return "no_candidate"
    a = results[0]
    if a["codes"]["ine_mun"] != row["ine_mun"]:
        return "municipality"
    if a["match_level"] != "number":
        return "number_unresolved"
    if distance(row, a) > 100:
        if any(distance(row, x) <= 100 for x in results[1:]):
            return "ranking"
        return "distant_point"
    return "within100"


def load(path):
    return json.load(open(path))


data = load(".cache/dev.json")
base = load(sys.argv[1])
after = load(sys.argv[2]) if len(sys.argv) > 2 else base
counts = Counter()
transitions = Counter()
for row, prev, cur in zip(data, base, after, strict=True):
    assert row["id"] == prev["id"] == cur["id"]
    old, new = bucket(row, prev), bucket(row, cur)
    counts[new] += 1
    if old != new:
        transitions[old + " -> " + new] += 1
    if new == "no_candidate":
        counts[
            "miss_multiple_commas"
            if row["address"].count(",") > (2 if row["form"] == "unit" else 1)
            else "miss_other"
        ] += 1
print(dict(counts), dict(transitions))
