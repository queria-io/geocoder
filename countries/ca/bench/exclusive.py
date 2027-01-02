"""Count compact parcels answered by one engine only. No coordinates are exported."""

import json
import sys
from collections import Counter
from pathlib import Path

from extent import build


def load(name):
    with Path(".cache", name).open() as f:
        return list(map(json.loads, f))


def report(root, sample, ours, baseline):
    inputs = load(sample + ".jsonl")
    labels = build(Path(root), {r["id"]: r for r in inputs})
    if len(labels) != len(inputs):
        raise ValueError("Duplicate inputs")
    totals = Counter()
    for item, a, b in zip(
        inputs, load(ours + ".rows"), load(baseline + ".rows"), strict=True
    ):
        if any(
            item[k] != a[k] or item[k] != b[k] for k in ("region", "source", "kind")
        ):
            raise ValueError("Mismatched input order")
        if labels[item["id"]] not in ("25", "50", "100"):
            continue
        if a["answered"] == b["answered"]:
            totals["both" if a["answered"] else "neither"] += 1
            continue
        row, tag = (a, "candidate") if a["answered"] else (b, "baseline")
        group = (
            "near"
            if row["error"] <= 100
            else "far"
            if row["error"] > 1000
            else "middle"
        )
        totals[tag + "/" + group] += 1
    return totals


if __name__ == "__main__":
    print(json.dumps(report(*sys.argv[1:]), indent=2, sort_keys=True))
