"""Supplemental geographic check using independent EPA program observations."""

import collections
import csv
import hashlib
import json
import re

from sample import assign, sample
from supplement import root, select, states


def key(row):
    return re.sub(r"[^A-Z0-9]", "", row["address"].upper())


seen = set()
ids = set()
for line in (root / "facilities.jsonl").open():
    row = json.loads(line)
    ids.add(row["id"])
    seen.add(key(row))

weights = collections.Counter()
for r in csv.DictReader(open(root / "coverage.csv")):
    weights[r["state"]] += int(r["population"])

rows = []
for state in sorted(states().values()):
    start = len(rows)
    for row in select(state).values():
        if row["id"] in ids or key(row) in seen:
            continue
        if not (-90 < row["lat"] < 90 and -180 < row["lng"] < 180):
            continue
        if not re.search(r" [0-9]{5}(?:-?[0-9]{4})?$", row["address"]):
            continue
        if (
            not row["method"].startswith("GPS")
            and row["method"] != "CLASSICAL SURVEYING TECHNIQUES"
        ):
            raise ValueError("Unsupported observation")
        ids.add(row["id"])
        seen.add(key(row))
        row["split"] = "program"
        rows.append(row)
    print(state, len(rows) - start, flush=True)

panel = dict(sample(rows, weights, min(3000, len(rows))))["population"]
assign(panel)
path = root / "program-check.json"
path.write_text(json.dumps(panel))
print(
    len(rows),
    len(panel),
    len({r["state"] for r in panel}),
    hashlib.sha256(path.read_bytes()).hexdigest(),
)
