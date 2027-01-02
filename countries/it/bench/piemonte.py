"""Aggregate changes on development data only, with an optional naming diagnostic."""
from collections import Counter, defaultdict
import csv
import hashlib
import json
from pathlib import Path
import re
import sys
import unicodedata

from compare import compare, error
from score import distance

CACHE = Path(".cache")
PANELS = ("dev","extra-repeat-dev","extra-dev")


def read(path):
    rows = json.loads(path.read_bytes())
    for r in rows:
        if int(hashlib.sha256(("it-42/"+r["code"]).encode()).hexdigest(),16)%5==0:
            raise ValueError("Held-out municipality")
    return rows


def norm(label):
    label = "".join(c for c in unicodedata.normalize("NFD",label.lower())
                    if not unicodedata.combining(c))
    return re.sub("[^a-z0-9]+"," ",label).strip()


def diagnostic(rows):
    # Simulate using the name after an Italian road type, without indexing any reference data.
    places = defaultdict(list)
    with (CACHE/"places.csv").open() as f:
        for p in csv.DictReader(f):
            places[p["code"],norm(p["name"])].append(
                dict(latitude=round(float(p["y"]),7),longitude=round(float(p["x"]),7)))
    stats = defaultdict(Counter)
    for row in rows:
        if not row["answers"] or row["answers"][0]["match_level"]!="municipality":
            continue
        street = norm(row["address"].split(",")[0].rsplit(" ",1)[0])
        kind,_,name = street.partition(" ")
        if kind not in ("via","strada"):
            continue
        hits = places[row["code"],name]
        if len(hits)!=1:
            continue
        a,b = error(row),distance(row,hits[0])
        s = stats[kind]
        s["n"] += 1
        s["closer"] += b<a
        s["farther"] += b>a
        s["net_within_100"] += (b<=100)-(a<=100)
        s["net_over_1000"] += (b>1000)-(a>1000)
    return stats


def changes(before,after):
    report = compare(before,after)
    groups = defaultdict(Counter)
    for a,b in zip(before,after,strict=True):
        if a["answers"]==b["answers"]:
            continue
        kind = norm(a["address"]).split()[0]
        x,y = error(a),error(b)
        for label in ("all","kind/"+kind,"province/"+b["answers"][0]["codes"]["province"]):
            s = groups[label]
            s["n"] += 1
            s["closer"] += y<x
            s["farther"] += y>x
            s["net_within_100"] += (y<=100)-(x<=100)
            s["net_over_1000"] += (y>1000)-(x>1000)
            s["new_over_1000"] += x<=1000<y
            s["multiple"] += len(b["answers"])>1
            s["fallback_retained"] += a["answers"][0] in b["answers"]
    report["changed_lists"] = groups
    return report


if __name__=="__main__":
    baseline = Path(sys.argv[1])
    results = {}
    for panel in PANELS:
        filename = f"it-{panel}.json"
        before = read(baseline/filename)
        results[panel] = diagnostic(before) if "--diagnostic" in sys.argv else changes(before,read(CACHE/filename))
    print(json.dumps(results,indent=2))
