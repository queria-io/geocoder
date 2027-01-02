"""Paired scoring. Save only aggregates outside the ignored cache."""

import csv, json, os, sys
from statistics import median_low
from sample import assign, root
from collections import defaultdict


def load(name):
    return json.loads((root / name).read_text())


def error(r):
    return r["hits"][0]["error"] if r["hits"] else float("inf")


def score(items):
    a, b, t = zip(*items)
    ea = list(map(error, a))
    eb = list(map(error, b))

    def stats(x):
        d = [error(i) for i in x if i["hits"]]
        return [
            len(d),
            sum(i["hits"][0]["number"] for i in x if i["hits"]),
            round(median_low(d), 1) if d else "",
            sum(e <= 100 for e in d),
            sum(e > 1000 for e in d),
        ]

    place = [
        y["place"] == z["place"] for y, z in zip(b, t) if z["place"] and "place" in y
    ]
    return [
        len(a),
        *stats(a),
        *stats(b),
        sum(place),
        len(place),
        sum(x <= 100 < y for x, y in zip(ea, eb)),
        sum(x > 100 >= y for x, y in zip(ea, eb)),
        sum(y > x for x, y in zip(ea, eb)),
        sum(
            1000 < y < float("inf") and not 1000 < x < float("inf")
            for x, y in zip(ea, eb)
        ),
        sum(x["ambiguous"] for x in b),
        sum(
            1000 < error(x) < float("inf") and min(h["error"] for h in x["hits"]) <= 100
            for x in b
        ),
    ]


split, *panels = sys.argv[1:]
assert split in ("dev", "check")
w = csv.writer(sys.stdout, lineterminator="\n")
w.writerow(
    "panel split pattern n old_answer old_number old_median old_near old_far answer number median near far correct_place place_n lost100 gained100 farther new_far ambiguous recoverable_far".split()
)
for p in panels:
    old, new = (
        ("old", "final")
        if split == "check"
        else ("base" if p in ("apt", "borough") else "v0", "v1")
    )
    old = os.getenv("BASE_TAG", old)
    new = os.getenv("TRIAL_TAG", new)
    original = load(f"{p}-{split}.json")
    a, b = [load(f"{p}-{split}-{v}") for v in [old, new]]
    groups = defaultdict(list)
    if all("lat" in r["hits"][0] for r in b if r["hits"]):
        locations = [
            dict(state=t["state"], lat=r["hits"][0]["lat"], lng=r["hits"][0]["lng"])
            if r["hits"]
            else dict(state="", lat=0, lng=0)
            for r, t in zip(b, original, strict=True)
        ]
        assign(locations)
        for y, l in zip(b, locations):
            y["place"] = l["place"]
    for x, y, t in zip(a, b, original, strict=True):
        assert x["id"] == y["id"] == t["id"]
        for key in ("all", t["pattern"]):
            groups[key].append((x, y, t))
    for k, g in groups.items():
        w.writerow([p, split, k, *score(g)])
