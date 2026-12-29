"""Freeze a fresh balanced diagnostic panel from remaining Saarland check sites."""

import hashlib
import sys
import json
from collections import defaultdict
from pathlib import Path

root = Path(".cache")
final = "--confirm" in sys.argv


def read(panel):
    return json.loads((root / (panel + ".json")).read_text())


def digest(s):
    salt = "de-ext2:" if final else "de-ext1:"
    return hashlib.sha256((salt + s).encode()).hexdigest()


used = read("sl-check-paired") + read("sl-reserve")
if final:
    used += read("sl-extension")


def address(r):
    return r["plz"], r["street"], r["number"]


ids = {r["oid"] for r in used}
points = {(r["lat"], r["lon"]) for r in used}
lines = {address(r) for r in used}
groups = defaultdict(list)
for row in sorted(read("sl-check"), key=lambda x: digest(x["oid"])):
    point = row["lat"], row["lon"]
    if row["oid"] in ids or point in points or address(row) in lines:
        continue
    group = groups[row["municipality"]]
    if len(group) < (100 if final else 30):
        group.append(row)
        points.add(point)
        lines.add(address(row))
data = [r for group in groups.values() for r in group]
p = root / ("sl-confirm.json" if final else "sl-extension.json")
p.write_text(json.dumps(data, ensure_ascii=False))
print(len(groups), len(data), hashlib.sha256(p.read_bytes()).hexdigest())
