"""Fit optional county numbering axes using only TIGER road sides."""

import json
import numpy as np
from pathlib import Path
import sys, re
import duckdb


def fit(code):
    if not re.fullmatch("[0-9]{5}", code):
        raise ValueError("Invalid county")
    db = duckdb.connect(config={"threads": 1, "memory_limit": "1GB"})
    s = db.execute(
        f"select a::int,b::int,line from '.cache/roads/{code}.parquet'"
    ).fetchall()
    db.close()
    models = {}
    for j, d in enumerate("WN"):
        pts = []
        for a, b, encoded in s:
            line = json.loads(encoded)
            u, v = line[0], line[-1]
            if (
                abs(v[j] - u[j]) > abs(v[1 - j] - u[1 - j])
                and (v[j] - u[j]) * (b - a) * (1 if j else -1) > 0
            ):
                pts.append([(a + b) / 2, (u[j] + v[j]) / 2])
        if len(pts) < 2:
            raise ValueError(f"No directional spread in {code} on {d}")
        x, y = np.array(sorted(pts)).T
        mid = len(x) // 2
        # Seed the line with the median of each half to resist extreme ranges.
        if np.median(x[mid:]) == np.median(x[:mid]):
            raise ValueError("No spread in house numbers")
        slope = (np.median(y[mid:]) - np.median(y[:mid])) / (
            np.median(x[mid:]) - np.median(x[:mid])
        )
        intercept = np.median(y - slope * x)
        # Bound the refits and trim residuals beyond three median absolute errors.
        for _ in range(8):
            err = np.abs(y - x * slope - intercept)
            keep = err <= 3 * np.median(err)
            if np.ptp(x[keep]) == 0:
                raise ValueError("No spread after trimming")
            slope, intercept = np.polyfit(x[keep], y[keep], 1)
        if slope * (1 if j else -1) <= 0:
            raise ValueError("Inconsistent numbering direction")
        models[d] = (slope, intercept)
        print(d, len(x), keep.sum(), np.median(err), "degrees")
    return models


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("Provide verified grid counties")
    Path(".cache/axes.json").write_text(
        json.dumps([dict(geoid=c, axes=fit(c)) for c in sys.argv[1:]], allow_nan=False)
    )
