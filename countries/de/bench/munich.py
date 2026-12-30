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
