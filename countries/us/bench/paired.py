"""Paired row bootstrap on local score files. Print aggregates only."""

import json
import sys
from pathlib import Path

import numpy as np


def matrix(rows):
    return np.array(
        [
            [
                r["answered"],
                r["number"],
                r["place"],
                r["error"],
                r["error"] is not None and r["error"] <= 100,
                None if r["error"] is None else r["error"] > 1000,
            ]
            for r in rows
        ],
        dtype=float,
    )


def metrics(rows):
    scores = np.nanmean(rows, axis=1) * 100
    scores[:, 3] = np.nanquantile(rows[:, :, 3], 0.5, axis=1, method="lower")
    return scores


def paired(left, right):
    a, b = [json.loads(Path(f).read_text()) for f in (left, right)]
    ids = lambda rows: [(r["id"], r["truth"]) for r in rows]
    if not a or ids(a) != ids(b) or len({r["id"] for r in a}) != len(a):
        raise ValueError("Different or duplicate samples")
    x, y = matrix(a), matrix(b)
    rng = np.random.default_rng(20261229)
    draws = []
    for _ in range(100):
        ix = rng.integers(len(x), size=(20, len(x)))
        draws.append(metrics(x[ix]) - metrics(y[ix]))
    lo, hi = np.nanquantile(np.vstack(draws), [0.025, 0.975], axis=0)
    joint = (x[:, 0] * y[:, 0]).astype(bool)
    print("Rows", len(a), "common answers", int(joint.sum()))
    print("Metric,first,second,difference,low,high,common_first,common_second")
    values = [metrics(t[None])[0] for t in (x, y, x[joint], y[joint])]
    for i, key in enumerate(
        ("answers", "numbers", "place", "median_m", "within100", "over1000")
    ):
        p, q, r, s = [v[i] for v in values]
        print(
            key,
            *(round(float(n), 3) for n in (p, q, p - q, lo[i], hi[i], r, s)),
            sep=",",
        )


if __name__ == "__main__":
    paired(*sys.argv[1:])
