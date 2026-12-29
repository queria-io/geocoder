"""Diagnostic lower bounds on development failures using indexed road geometry."""

import sys
import collections
import json
import math
import re
from pathlib import Path

import duckdb
import shapely

root = Path(".cache")
areas = {
    "county": ("county-side", ["12086"]),
    "bay": ("bay-compact-dev", ["06075"]),
    "lakes": (
        "lakes-compact-dev",
        ["26093", "26099", "26115", "26125", "26147", "26161", "26163"],
    ),
}
if "--rural" in sys.argv:
    areas = {"rural": ("rural-dev-v1", areas["lakes"][1])}
db = duckdb.connect(config={"memory_limit": "512MB", "threads": 1})

# Loose latitude/longitude boxes are used only to avoid testing distant lines.
for panel, (label, counties) in areas.items():
    rows = json.loads((root / (panel + "-dev.json")).read_text())
    results = json.loads((root / label).read_text())
    failures = {}
    for x, y in zip(rows, results, strict=True):
        if x["id"] != y["id"]:
            raise ValueError("Sample order changed")
        if "hits" in y:
            y["answered"] = bool(y["hits"])
            y["error"] = y["hits"][0]["error"] if y["hits"] else None
        if y["error"] is not None and y["error"] <= 100:
            continue
        match = re.match(r"^(\d+) ", x["address"])
        failures[x["id"]] = [
            x["lat"],
            x["lng"],
            int(match[1]) if match else None,
            y["answered"],
            False,
            False,
        ]
    for code in counties:
        # Group nearby failures by degree hundredths before the exact distance check.
        groups = collections.defaultdict(list)
        for row in failures.values():
            for i in (-1, 0, 1):
                for j in (-1, 0, 1):
                    groups[
                        math.floor(row[0] * 100) + i, math.floor(row[1] * 100) + j
                    ].append(row)
        cursor = db.execute(
            "select line,a::bigint,b::bigint,parity from read_parquet(?)",
            [str(root / "roads" / (code + ".parquet"))],
        )
        while chunk := cursor.fetchmany(2048):
            for line, a, b, parity in chunk:
                pts = json.loads(line)
                xmin = min(x for x, y in pts)
                xmax = max(x for x, y in pts)
                ymin = min(y for x, y in pts)
                ymax = max(y for x, y in pts)
                for i in range(math.floor(100 * ymin), math.floor(100 * ymax) + 1):
                    for j in range(math.floor(100 * xmin), math.floor(100 * xmax) + 1):
                        for r in groups.get((i, j), ()):
                            lat, lng, n = r[:3]
                            if (
                                r[5]
                                or not xmin - 0.002 < lng < xmax + 0.002
                                or not ymin - 0.002 < lat < ymax + 0.002
                            ):
                                continue
                            scale = 111195 * math.cos(math.radians(lat))
                            local = shapely.LineString(
                                [
                                    ((x - lng) * scale, (y - lat) * 111195)
                                    for x, y in pts
                                ]
                            )
                            if local.distance(shapely.Point(0, 0)) > (
                                137 if panel == "rural" else 126
                            ):
                                continue
                            r[4] = True
                            if (
                                n is not None
                                and min(a, b) <= n <= max(a, b)
                                and parity != ("E" if n % 2 else "O")
                            ):
                                r[5] = True
    for answered in (True, False):
        failed = [r for r in failures.values() if r[3] == answered]
        print(
            panel,
            "distant" if answered else "missing",
            len(failed),
            sum(not r[4] for r in failed),
            sum(r[4] and not r[5] for r in failed),
            sum(r[5] for r in failed),
            flush=True,
        )
