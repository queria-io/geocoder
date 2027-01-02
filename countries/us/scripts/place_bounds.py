"""Extract conservative place envelopes from the same polygons used by geo."""

import csv
import unicodedata

import duckdb
import shapely


def label(name):
    # Match clean() in src/parse.ts. Keep all places with each label, across states.
    text = "".join(
        c
        for c in unicodedata.normalize("NFD", name)
        if c != "." and not unicodedata.category(c).startswith("M")
    )
    return " ".join(text.upper().split())


def export(db, output):
    db.execute(
        "select name,geometry from '.cache/boundaries.parquet' where kind='place'"
    )
    writer = csv.writer(output)
    writer.writerow(["city", "west", "south", "east", "north"])
    while rows := db.fetchmany(512):
        for name, geometry in rows:
            shape = shapely.from_geojson(geometry)
            if not shape.is_empty:
                writer.writerow([label(name), *shape.bounds])


if __name__ == "__main__":
    with duckdb.connect(config={"threads": 1, "memory_limit": "1GB"}) as db:
        with open(".cache/place_bounds.csv", "w", newline="") as output:
            export(db, output)
