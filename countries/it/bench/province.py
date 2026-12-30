"""Exercise a province code that can independently name another municipality."""
from collections import Counter, defaultdict
import csv
import sys
import json
from pathlib import Path

cache = Path(".cache")
with (cache/"municipal-coverage.csv").open() as f:
    cities = [r for r in csv.DictReader(f) if r["city"]]
names = {r["city"].upper() for r in cities if len(r["city"])==2}
panel = []
for r in cities:
    name,province = r["city"],r["province"]
    if province in names:
        for kind,place in [("control",name),("typo",name+"x")]:
            panel.append(dict(address=f"Via Fittizia 1, {place} {province}",code=r["code"],kind=kind))
    if name.upper() in names:
        for place in (name,name+" "+province):
            panel.append(dict(address=f"Via Fittizia 1, {place}",code=r["code"],kind="short"))
(cache/"province.json").write_text(json.dumps(panel))


def score(path):
    stats = defaultdict(Counter)
    for row in json.loads(Path(path).read_bytes()):
        group = stats[row["kind"]]
        group["n"] += 1
        if not row["answers"]:
            group["miss"] += 1
        elif row["answers"][0]["codes"]["municipality"]==row["code"]:
            group["correct"] += 1
        else:
            group["wrong"] += 1
    return stats


if sys.argv[1:]:
    print(json.dumps([score(path) for path in sys.argv[1:]],indent=2))
