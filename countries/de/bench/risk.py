"""Estimate the cost of refusing homonymous places, using local results only."""

import collections
import json
import re
import unicodedata
from pathlib import Path

import duckdb


def fold(s):
    s = unicodedata.normalize("NFC", s).lower()
    for a, b in zip("äöüß", ("ae", "oe", "ue", "ss")):
        s = s.replace(a, b)
    return re.sub("[^a-z0-9]", "", s)


cache = Path(".cache")
states = collections.defaultdict(set)
db = duckdb.connect(config={"memory_limit": "1GB", "threads": 1})
for name, state in db.sql("select locality,state from '.cache/DE.parquet'").fetchall():
    states[fold(name)].add(state)
report = {}
for panel, mode in [("dev", "plain"), ("check", "nozip"), ("sl-check-paired", "nozip")]:
    records = json.loads((cache / (panel + ".json")).read_text())
    ids = json.loads((cache / (panel + "-" + mode + ".ids")).read_text())
    counts = collections.Counter()
    for row, oid in zip(records, ids):
        if not oid or oid.startswith("DE:"):
            continue
        key = fold(row["municipality"])
        status = "original" if oid == row["state"] + ":" + row["oid"] else "other"
        counts[status] += 1
        if len(states[key]) > 1:
            counts[status + "_multiple_states"] += 1
        if states[key] - {oid.split(":")[0]}:
            counts[status + "_competing_state"] += 1
    report[panel] = dict(n=len(ids), **counts)
print(json.dumps(report, indent=2))
