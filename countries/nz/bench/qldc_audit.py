"""Post-score diagnosis of unanswered records. Emit counts only."""
from collections import defaultdict, Counter
import json
import re
import sys

import duckdb
from aggregate import read, metres
from waimakariri import key

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.read_parquet(sys.argv[1]).create_view("sites")
by_number = defaultdict(list)
for number, road, lat, lon in db.sql("""
    select full_address_number, full_road_name, latitude, longitude from sites
    where address_lifecycle='Current' and territorial_authority='Queenstown-Lakes District'
""").fetchall():
    by_number[number.lower()].append((key(road), dict(latitude=lat, longitude=lon)))


def classify(row):
    parts = row["address"].lower().split(maxsplit=1)
    if len(parts) != 2 or not re.fullmatch(r"(?:[a-z0-9]+/)?\d+[a-z]?(?:-\d+[a-z]?)?", parts[0]):
        return "number_format"
    number, text = parts
    candidates = [(road, point) for road, point in by_number[number] if key(text).startswith(road)]
    if candidates:
        if any(metres(row, [p]) <= 100 for _, p in candidates):
            return "literal_road_near"
        return "literal_road_distant"
    if any(metres(row, [p]) <= 100 for _, p in by_number[number]):
        return "number_near_road_differs"
    return "no_nearby_literal_number"


truth, answers = map(read, sys.argv[2:4])
other = read(sys.argv[4]) if len(sys.argv) == 5 else [[] for _ in truth]
counts = Counter()
wins = Counter()
for row, result, alternative in zip(truth, answers, other, strict=True):
    if not result:
        label = classify(row)
        counts[label] += 1
        if metres(row, alternative) <= 100:
            wins[label] += 1
print(json.dumps(dict(missing=counts, comparator_within100=wins), indent=2))
