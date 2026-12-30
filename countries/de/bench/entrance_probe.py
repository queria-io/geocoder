"""Diagnostic only. No cadastral, index or geocoder input. No location output."""

import argparse
import csv
import math
from pathlib import Path

import numpy as np


def number(s):
    v = float(s.replace(",", "."))
    if not math.isfinite(v):
        raise ValueError("Non-finite observation")
    return v


def intersection(rows, columns, origin):
    """Approximate horizontal rays on a full-width, 8192 pixel panorama."""
    xy = np.array([[number(row[axis + "-" + origin]) for axis in "XY"] for row in rows])
    angles = np.radians(
        [
            number(row["H-Sensor"]) + (u - 4096) * 360 / 8192
            for row, u in zip(rows, columns, strict=True)
        ]
    )
    rays = np.column_stack((np.sin(angles), np.cos(angles)))
    normals = np.column_stack((np.cos(angles), -np.sin(angles)))
    offset = xy.mean(axis=0)
    rhs = ((xy - offset) * normals).sum(axis=1)
    fit, _, rank, singular = np.linalg.lstsq(normals, rhs, rcond=None)
    if rank < 2 or singular[0] > 20 * singular[-1]:
        raise ValueError("Insufficient angular separation")
    if np.any(((fit + offset - xy) * rays).sum(axis=1) <= 0):
        raise ValueError("Intersection behind camera")
    return fit + offset, float(np.max(np.abs(normals @ fit - rhs)))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("trajectory", type=Path)
    parser.add_argument("marks", type=Path)
    parser.add_argument("--strip", type=Path)
    args = parser.parse_args()
    with args.trajectory.open() as stream:
        poses = {row["ImageName"]: row for row in csv.DictReader(stream, delimiter=";")}
    with args.marks.open() as stream:
        obs = list(csv.DictReader(stream))
    if len({o["image"] for o in obs}) != len(obs) or len(obs) < 3:
        raise ValueError("Use at least three distinct views")
    rows = [poses[o["image"]] for o in obs]
    left = [number(o["left"]) for o in obs]
    right = [number(o["right"]) for o in obs]
    if not all(0 <= u < v < 8192 for u, v in zip(left, right, strict=True)):
        raise ValueError("Invalid pixel span")
    print("poses", len(poses), "views", len(obs))
    strip = np.load(args.strip, allow_pickle=False) if args.strip else None
    for origin in ["Ori", "Sensor"]:
        a, e = intersection(rows, left, origin)
        b, f = intersection(rows, right, origin)
        width = np.linalg.norm(b - a)
        if width < 0.1:
            raise ValueError("Degenerate opening")
        print(
            origin, "span m", round(width, 2), "max ray residual m", round(max(e, f), 3)
        )
        if strip is None:
            continue
        # Compare facade points just outside both jambs to the fitted wall.
        along = (b - a) / width
        delta = strip[:, :2] - a
        u = delta @ along
        v = delta @ np.array([-along[1], along[0]])
        z = strip[:, 2] - np.median([number(r["Z-Sensor"]) for r in rows])
        for label, mask in [
            ("left", (u >= -0.75) & (u < 0)),
            ("right", (u > width) & (u <= width + 0.75)),
        ]:
            distances = np.abs(v[mask & (np.abs(v) < 2) & (abs(z) < 1)])
            print(
                label,
                "local returns",
                len(distances),
                "median wall offset m",
                round(float(np.median(distances)), 2) if len(distances) else None,
            )


if __name__ == "__main__":
    main()
