"""Attach Wisconsin civil towns to complete geometries in a regional build."""

import argparse
import csv
import json
from pathlib import Path

import duckdb
import shapefile
import shapely as sh


def classify(tree, areas, shapes):
    indices, matches = tree.query(shapes, predicate="within")
    found = {}
    for i, j in zip(indices, matches):
        found[i] = areas[j] if i not in found else None
    return found


def stage(boundary, counties, files, target):
    areas = []
    with shapefile.Reader(str(boundary)) as sf:
        for item in sf.iterShapeRecords():
            r = item.record
            if r.GEOID[:5] in counties and r.NAMELSAD.endswith(" town"):
                areas.append(
                    (
                        r.GEOID,
                        "TOWN OF " + r.NAME.upper(),
                        sh.geometry.shape(item.shape.__geo_interface__),
                    )
                )
    if not areas:
        raise ValueError("No Wisconsin towns in the requested counties")
    tree = sh.STRtree([a[2] for a in areas])
    db = duckdb.connect(config={"threads": 2, "memory_limit": "1GB"})
    with target.open("w") as stream:
        writer = csv.writer(stream)
        writer.writerow(["kind", "source_id", "civic", "geo"])
        for kind, path in files:
            if kind == "address":
                db.execute("select id,lng,lat from read_parquet(?)", [path])
            else:
                db.execute(
                    "select id,line from read_parquet(?) where geoid in (select unnest(?))",
                    [path, counties],
                )
            while rows := db.fetchmany(10000):
                if kind == "address":
                    shapes = [sh.Point(x, y) for _, x, y in rows]
                else:
                    shapes = [
                        sh.LineString(line) if len(line) > 1 else sh.LineString()
                        for _, line in ((i, json.loads(l)) for i, l in rows)
                    ]
                for i, area in classify(tree, areas, shapes).items():
                    if area:
                        writer.writerow([kind, rows[i][0], area[1], area[0]])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("boundary", type=Path)
    parser.add_argument("counties", nargs="+")
    parser.add_argument("--grid", action="store_true")
    args = parser.parse_args()
    if not all(
        c.startswith("55") and len(c) == 5 and c.isdigit() for c in args.counties
    ):
        parser.error("Use Wisconsin county GEOIDs")
    files = (
        [("range", ".cache/grid/*.parquet")]
        if args.grid
        else [("address", ".cache/points.parquet"), ("range", ".cache/roads.parquet")]
    )
    stage(args.boundary, args.counties, files, Path(".cache/towns.csv"))
