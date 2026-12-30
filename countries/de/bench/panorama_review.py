"""Summarize overlapping passes and validate marks on omitted views.

Potsdam LB5 survey only. No address/index input or location output.
"""

import argparse
import csv
from pathlib import Path

import numpy as np
from entrance_probe import intersection, number


def poses(source):
    with source.open() as stream:
        rows = list(csv.DictReader(stream, delimiter=";"))
    if len({r["ImageName"] for r in rows}) != len(rows):
        raise ValueError("Ambiguous image name")
    return rows


def overlap(a, b, limit):
    # Use true differences in heading around north. Count each A frame once.
    d = np.linalg.norm(a[:, None, :2] - b[None, :, :2], axis=2)
    angle = np.abs((a[:, None, 2] - b[None, :, 2] + 180) % 360 - 180)
    return np.any((d <= limit) & (angle >= 150), axis=1)


def holdout(rows, cols, origin):
    """Leave one frame out. Predict its horizontal pixel, wrapping at the seam."""
    if len(rows) < 4 or len(rows) != len(cols):
        raise ValueError("At least four views required")
    residuals = []
    for j, row in enumerate(rows):
        xy, _ = intersection(rows[:j] + rows[j + 1 :], cols[:j] + cols[j + 1 :], origin)
        delta = xy - np.array([number(row[k + "-" + origin]) for k in "XY"])
        azimuth = np.degrees(np.arctan2(*delta))
        pixel = 4096 + 8192 * (azimuth - number(row["H-Sensor"])) / 360
        residuals.append(abs((pixel - cols[j] + 4096) % 8192 - 4096))
    return residuals


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("trajectory", type=Path)
    parser.add_argument("marks", type=Path, nargs="*")
    args = parser.parse_args()
    data = poses(args.trajectory)
    by_name = {row["ImageName"]: row for row in data}
    passes = []
    for run in ["run0330a", "run0330b"]:
        p = np.array(
            [
                [number(r[k]) for k in ["X-Ori", "Y-Ori", "H-Sensor"]]
                for r in data
                if run in r["ImageName"]
            ]
        )
        passes.append(p)
        print(
            run,
            len(p),
            "median step m",
            round(
                float(np.median(np.linalg.norm(np.diff(p[:, :2], axis=0), axis=1))), 2
            ),
        )
    for k in (10, 20, 30):
        print(
            "opposite pass within",
            k,
            "m A/B",
            int(overlap(*passes, k).sum()),
            int(overlap(*passes[::-1], k).sum()),
        )
    for i, path in enumerate(args.marks):
        with path.open() as f:
            marks = list(csv.DictReader(f))
        rows = [by_name[m["image"]] for m in marks]
        if len({r["ImageName"] for r in rows}) != len(rows):
            raise ValueError("Duplicate frame")
        if not all(0 <= number(m["left"]) < number(m["right"]) < 8192 for m in marks):
            raise ValueError("Invalid mark")
        for origin in ["Ori", "Sensor"]:
            errors = []
            for side in ["left", "right"]:
                errors.extend(holdout(rows, [number(m[side]) for m in marks], origin))
            print(
                i + 1,
                len(rows),
                origin,
                "held-out median/max px",
                round(float(np.median(errors)), 2),
                round(float(max(errors)), 2),
            )


if __name__ == "__main__":
    main()
