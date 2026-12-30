"""Compare aggregated metrics by department. Inputs must already be paired."""

import csv
import json
import sys
from pathlib import Path

reference, reader = [
    json.loads(Path(f).read_text())["department"] for f in sys.argv[1:3]
]
if sorted(reference) != sorted(reader):
    raise ValueError("Mismatched coverage")
writer = csv.writer(sys.stdout, lineterminator="\n")
writer.writerow(
    [
        "department",
        "n",
        *[
            f"{name}_{metric}"
            for name in ["reference", "reader"]
            for metric in [
                "answered",
                "commune",
                "number",
                "within100",
                "over1000",
                "p50",
                "p95",
            ]
        ],
        "delta_within100",
    ]
)
for code in sorted(reference):
    pair = [reference[code], reader[code]]
    n = pair[0]["n"]
    if pair[1]["n"] != n:
        raise ValueError("Mismatched sample")
    counts = []
    for row in pair:
        counts.extend(
            [
                row["answered"],
                round(row["commune"][0] * n),
                round(row["number"][0] * n),
                round(row["within"]["100"][0] * n),
                round(row["over1000"][0] * n),
                row["p50"],
                row["p95"],
            ]
        )
    writer.writerow([code, n, *counts, counts[10] - counts[3]])
