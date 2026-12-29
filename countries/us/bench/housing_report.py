"""Compare local score files. Emit only grouped counts, never row IDs or inputs."""

import csv
import json
import sys
from pathlib import Path
from statistics import median_low

root = Path(".cache")


def load(k):
    return json.loads((root / k).read_text())


def worse(x, y):
    def distance(r):
        return float("inf") if r["error"] is None else r["error"]

    return bool(
        x["answered"]
        and not y["answered"]
        or x["number"]
        and not y["number"]
        or x["place"]
        and not y["place"]
        or distance(x) < distance(y)
    )


def summarize(group):
    errors = [x["error"] for x in group if x["answered"]]
    return (
        len(group),
        len(errors),
        sum(x["number"] for x in group),
        sum(x["place"] is not None for x in group),
        sum(bool(x["place"]) for x in group),
        median_low(errors) if errors else "",
        sum(x <= 100 for x in errors),
        sum(x > 1000 for x in errors),
    )


def compare(panel, split, base, new, writer):
    before = load(base)
    after = load(new)
    ids = [x["id"] for x in before]
    if ids != [x["id"] for x in after] or len(ids) != len(set(ids)):
        raise ValueError("Sample mismatch")
    if split == "check" and set(ids).intersection(
        x["id"] for x in load(panel + "-dev.json")
    ):
        raise ValueError("Repeated development IDs")

    def write(kind, key, pairs):
        a, b = zip(*pairs)
        writer.writerow(
            [
                panel,
                split,
                kind,
                key,
                *summarize(a),
                *summarize(b),
                sum(worse(x, y) for x, y in pairs),
                sum(x["answered"] and not y["answered"] for x, y in pairs),
                sum(
                    (x["error"] is None or x["error"] > 100)
                    and y["error"] is not None
                    and y["error"] <= 100
                    for x, y in pairs
                ),
                sum(
                    x["error"] is not None
                    and x["error"] <= 100
                    and (y["error"] is None or y["error"] > 100)
                    for x, y in pairs
                ),
            ]
        )

    pairs = list(zip(before, after))
    write("all", "all", pairs)
    write("intersection", "both", [p for p in pairs if all(r["answered"] for r in p)])
    for key in ("state", "pattern", "level"):
        for k in sorted(set(x[key] for x in after)):
            write(key, k, [p for p in pairs if p[1][key] == k])


if __name__ == "__main__":
    writer = csv.writer(sys.stdout, lineterminator="\n")
    cols = "n answered number place_n correct median_m within100 over1000".split()
    writer.writerow(
        [
            "panel",
            "split",
            "group",
            "key",
            *[prefix + s for prefix in ("before_", "after_") for s in cols],
            "regressed",
            "lost",
            "entered100",
            "left100",
        ]
    )
    for panel in sys.argv[1:]:
        compare(panel, "check", panel + "-base-check", panel + "-new-check", writer)
