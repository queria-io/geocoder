"""Wider population replication, disjoint from both smaller fresh panels."""

from sample import assign, root, sample
import collections, csv, json, sys, hashlib

split = sys.argv[1]
if split not in ("dev", "check"):
    raise ValueError("Expected a split")
used = {x["id"] for p in root.glob("fresh-*-*.json") for x in json.loads(p.read_text())}
weights = collections.Counter()
for r in csv.DictReader(open(root / "coverage.csv")):
    weights[r["state"]] += int(r["population"])
items = [
    r
    for line in open(root / "fresh.jsonl")
    if (r := json.loads(line))["split"] == split and r["id"] not in used
]
rows = dict(sample(items, weights, 3000))["population"]
assert len(rows) == 3000
assign(rows)
p = root / ("replicate-" + split + ".json")
p.write_text(json.dumps(rows))
print(split, len(rows), hashlib.sha256(p.read_bytes()).hexdigest())
