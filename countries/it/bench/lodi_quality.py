"""Report a source anomaly by municipality without publishing input addresses."""
from collections import Counter, defaultdict
import csv
import json
from pathlib import Path

cache = Path(".cache")
totals = defaultdict(Counter)
with (cache/"lombardy.csv").open(newline="") as f:
    for row in csv.DictReader(f):
        if row["id"].startswith("8vuy-6e5d:") and row["code"]:
            totals[row["code"]][row["num"]] += 1
excluded = {c for c, counts in totals.items() if counts["93"] == max(counts.values())}
summary = {}
for path in ("before-additions","it-additions","review-additions"):
    f = cache/(path+".json")
    if not f.exists():
        continue
    from score import score
    panels = {"held":[], "retained":[]}
    rows = json.loads(f.read_bytes())
    with (cache/"lombardy.csv").open(newline="") as raw:
        held = {r["id"] for r in csv.DictReader(raw) if r["code"] in excluded and r["num"]=="93"}
    for row in rows:
        panels["held" if row["input_id"] in held else "retained"].append(row)
    summary[path] = {k:score(v) for k,v in panels.items()}
print(json.dumps(dict(codes=sorted(excluded),frequency={
    c:{n:counts[n] for n in ("92","93","94")} for c,counts in sorted(totals.items())
},scores=summary),indent=2))
