"""Separate withdrawals from improvements and report warning coverage."""

import json
from collections import Counter
from pathlib import Path

from score import distance

root = Path(".cache")


def read(name):
    return json.loads((root / (name + ".json")).read_text())


report = {}
for panel in ("swaps", "locality", "locality-hole"):
    old = "locality-gaps" if panel == "locality-hole" else panel
    groups = {}
    for ref, before, after, warning in zip(
        read(panel),
        read(old + "-n"),
        read(panel + "-output"),
        read(panel + "-ambiguous"),
        strict=True,
    ):
        assert ref["id"] == before["id"] == after["id"]
        key = ref["form"] if panel == "swaps" else panel
        counts = groups.setdefault(key, Counter())
        counts["rows"] += 1
        a, b = before["results"], after["results"]
        counts["answered"] += bool(b)
        counts["warn_answer"] += warning and bool(b)
        counts["warn_abstain"] += warning and not b
        if a and not b:
            counts["withdrawn"] += 1
            d = distance(ref, a[0])
            counts["withdrawn_within100"] += d <= 100
            counts["withdrawn_over1000"] += d > 1000
        if b:
            counts["over1000"] += distance(ref, b[0]) > 1000
            counts["within100"] += distance(ref, b[0]) <= 100
            counts["unflagged_over1000"] += not warning and distance(ref, b[0]) > 1000
    report.update(groups)
print(json.dumps(report, indent=2, sort_keys=True))
