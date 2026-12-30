"""Aggregate leakage checks on the matching panels. Do not print records."""

from pathlib import Path
import json


def keys(fold):
    rows = json.loads(Path(".cache/" + fold + ".json").read_text())
    return [
        {r["cluster"] for r in rows},
        {(r["region"], r["address_id"]) for r in rows},
        {(r["latitude"], r["longitude"]) for r in rows},
        {r["address"].casefold() for r in rows},
    ]


for name, a, b in zip(
    ["street", "record", "position", "input"], keys("dev"), keys("check")
):
    print(name, len(a), len(b), len(a & b))
    assert not a & b
