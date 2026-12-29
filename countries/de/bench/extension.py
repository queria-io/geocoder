"""Freeze a fresh balanced diagnostic panel from remaining Saarland check sites."""

import hashlib
import json
from collections import defaultdict
from pathlib import Path

root = Path(".cache")


def read(panel):
    return json.loads((root / (panel + ".json")).read_text())


def digest(s):
    return hashlib.sha256(("de-ext1:" + s).encode()).hexdigest()


used = read("sl-check-paired") + read("sl-reserve")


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
    if len(group) < 30:
        group.append(row)
        points.add(point)
        lines.add(address(row))
data = [r for group in groups.values() for r in group]
p = root / "sl-extension.json"
p.write_text(json.dumps(data, ensure_ascii=False))
print(len(groups), len(data), hashlib.sha256(p.read_bytes()).hexdigest())
