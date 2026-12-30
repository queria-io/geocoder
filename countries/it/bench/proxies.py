"""Separate the municipality decision from the choice of a point inside it."""
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path
from score import distance, score

root = Path(".cache")
with (root / "cities.csv").open() as f:
    cities = {r["code"]:r for r in csv.DictReader(f)}
rows = json.loads(Path(sys.argv[1]).read_bytes())
groups = defaultdict(list)
for row in rows:
    groups[cities[row["code"]]["province"]].append(row)

result = {}
for name, sample in [("all", rows), *sorted(groups.items())]:
    result[name] = {"served": score(sample)}
def error(row):
    if not row["answers"]:
        return None
    return distance(row, row["answers"][0])


served = {id(row): error(row) for row in rows}
for row in rows:
    for hit in row["answers"]:
        if hit["match_level"] not in ("municipality", "locality"):
            raise ValueError("Expected municipality or locality proxies")
        city = cities[hit["codes"]["municipality"]]
        hit.update(latitude=float(city["lat"]), longitude=float(city["lon"]),
                   coordinates_level="municipality")
for name, sample in [("all", rows), *sorted(groups.items())]:
    result[name]["interior"] = score(sample)
    pairs = [(served[id(r)], error(r)) for r in sample if r["answers"]]
    result[name]["served_closer"] = sum(a < b for a, b in pairs)
    result[name]["served_farther"] = sum(a > b for a, b in pairs)
    result[name]["served_over_1km"] = sum(a > 1000 for a, b in pairs)
    result[name]["both_over_1km"] = sum(min(a,b) > 1000 for a, b in pairs)
print(json.dumps(result, indent=2))
