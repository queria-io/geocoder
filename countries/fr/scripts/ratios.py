"""Join census totals to observed point, active-building and WFS road counts."""

import csv
from pathlib import Path

import duckdb

root = Path(".cache")
db = duckdb.connect(config={"memory_limit": "800MB", "threads": 1})
census = {r["department"]: r for r in csv.DictReader((root / "coverage.csv").open())}
rows = []
for item in csv.DictReader((root / "inventory.csv").open()):
    dep = item["department"]
    row = census[dep].copy()
    if row["points"] != item["ban_points"]:
        raise ValueError(dep)
    existing = None
    if item["rnb"]:
        existing, total = db.execute(
            f"select count(*) filter(where status='constructed'),count(*) from '.cache/buildings/{dep}.parquet'"
        ).fetchone()
        if int(item["rnb"]) != total:
            raise ValueError("Stale inventory")
    row.update(
        constructed=existing,
        points_per_constructed=round(int(row["points"]) / existing, 4)
        if existing
        else None,
        ways=item["ways"],
        numbered_sections=item["numbered_expected"],
        downloaded_sections=item["numbered_observed"],
    )
    rows.append(row)
rows.sort(
    key=lambda r: (
        float(r["points_per_dwelling"] or "inf") >= 1,
        -float(r["population"] or 0),
    )
)
with (root / "regional.csv").open("w") as out:
    w = csv.DictWriter(out, fieldnames=list(rows[0]), lineterminator="\n")
    w.writeheader()
    w.writerows(rows)
print("Covered census areas", sum(bool(r["population"]) for r in rows))
print("Constructed buildings", sum(r["constructed"] or 0 for r in rows))
print(
    "Below one point per dwelling",
    sum(float(r["points_per_dwelling"] or "inf") < 1 for r in rows),
)
