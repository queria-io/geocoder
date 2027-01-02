"""Text agreement only. The municipal directory provides no coordinates."""

import csv
import hashlib
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import pyarrow.parquet as pq


def key(street, number):
    s = re.sub(
        "[^a-z0-9]",
        "",
        street.casefold().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue"),
    )
    return re.sub("str$", "strasse", s), number.lower().replace(" ", "")


p = Path(sys.argv[1])
assert (
    hashlib.sha256(p.read_bytes()).hexdigest()
    == "63af1b51b29432277a11e826140aea9dabaacf2dbab5f756999df7365178d20e"
)
with p.open(encoding="utf-8-sig", newline="") as f:
    labels = {(r["STRANAM"], r["HSZ"]) for r in csv.DictReader(f)}
official = {key(s, n) for s, n in labels}
points = pq.read_table(".cache/munich.parquet").to_pylist()
queries = sorted((r["street"], r["house"] + r["suffix"], r["oid"]) for r in points)
print(
    len(labels),
    len(queries),
    sum((s, n) in labels for s, n, _ in queries),
    sum(key(s, n) in official for s, n, _ in queries),
)
Path(".cache/munich.json").write_text(json.dumps(queries))


def expanded(s, n):
    road, num = key(s, n)
    return re.sub("pl$", "platz", road), num


by_key = defaultdict(list)
for s, n in sorted(labels):
    by_key[expanded(s, n)].append((s, n))
matched = [
    (*by_key[expanded(s, n)][0], oid)
    for s, n, oid in queries
    if len(by_key[expanded(s, n)]) == 1
]
print("uniquely paired", len(matched))
Path(".cache/munich-directory.json").write_text(json.dumps(matched))

# Negative controls use only numbers absent from both sources.
buildings = defaultdict(list)
known = {expanded(s, n) for s, n, _ in queries} | set(by_key)
for s, n, oid in queries:
    if ":multi:" in oid:
        buildings[oid.split(":multi:")[0]].append((s, n))
controls = set()
for addresses in buildings.values():
    streets = defaultdict(list)
    for s, n in addresses:
        if n.isdigit():
            streets[s].append(int(n))
        for other, _ in addresses:
            if other != s and expanded(other, n) not in known:
                controls.add((other, n, "cross"))
    for s, numbers in streets.items():
        for lo, hi in zip(sorted(numbers), sorted(numbers)[1:], strict=False):
            if 1 < hi - lo <= 20 and expanded(s, str(lo + 1)) not in known:
                controls.add((s, str(lo + 1), "gap"))
print(
    "shared buildings",
    len(buildings),
    "cross/gap",
    sum(k == "cross" for _, _, k in controls),
    sum(k == "gap" for _, _, k in controls),
)
Path(".cache/munich-negative.json").write_text(json.dumps(sorted(controls)))
