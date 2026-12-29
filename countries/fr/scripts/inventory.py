"""Reconcile only finished checkpoints. Never infer completeness from one WFS page."""

import csv
import json
from pathlib import Path

import duckdb

root = Path(".cache")
db = duckdb.connect(config={"memory_limit": "1GB", "threads": 1})
sections = {
    r["department"]: r for r in csv.DictReader((root / "sections/coverage.csv").open())
}
with (root / "inventory.csv").open("w") as output:
    w = csv.writer(output, lineterminator="\n")
    w.writerow(
        [
            "department",
            "ban_points",
            "indexed",
            "ways",
            "rnb",
            "rnb_updated",
            "rnb_bytes",
            "rnb_sha1",
            "rnb_url",
            "numbered_observed",
            "numbered_expected",
            "candidate_sides",
        ]
    )
    for row in csv.DictReader((root / "sources.csv").open()):
        dep = row["department"]
        path = root / "ways" / f"{dep}.parquet"
        n = points = 0
        if row["parquet"]:
            n, points, digest = db.execute(
                f"select count(*),sum(points),min(source_sha256) from '{path}'"
            ).fetchone()
            if digest != row["sha256"]:
                raise ValueError(dep)
        meta = root / "buildings" / f"{dep}.json"
        building = {}
        if meta.exists():
            building = json.loads(meta.read_text())
            size, lo, hi = db.execute(
                f"select count(*),min(source_sha1),max(source_sha1) from '{meta.with_suffix('.parquet')}'"
            ).fetchone()
            if size != building["n"] or size and (lo != hi or lo != building["sha1"]):
                raise ValueError(dep)
        s = sections[dep]
        w.writerow(
            [
                dep,
                row["points"],
                points,
                n,
                *[building.get(k) for k in ["n", "updated", "bytes", "sha1", "url"]],
                s["observed"] if s["expected"] else None,
                s["expected"],
                s["interpolable_sides"] if s["expected"] else None,
            ]
        )
print(
    db.execute(
        """select count(*),sum(ban_points),sum(indexed),sum(ways),count(rnb),sum(rnb),count(numbered_expected),sum(numbered_observed),sum(numbered_expected),sum(candidate_sides),count(*) filter(where numbered_observed=numbered_expected) from '.cache/inventory.csv'"""
    ).fetchone()
)
