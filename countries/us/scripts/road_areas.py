"""Cache locality only where the complete interpolation envelope is unambiguous."""

import csv
import os
from pathlib import Path

import duckdb
import numpy as np
import shapely as sh

# A 37 m setback in forward.ts can displace either axis by at most
# 2 * 37 / 110000 degrees below 60 degrees latitude. Restrict this fast
# path to short, non-wrapping lines. Longer lines use the spatial lookup.
margin = 2 * 37 / 110000


def classify(boxes, shapes):
    tree, geometries = shapes
    i, j = tree.query(boxes)
    intersects = sh.intersects(geometries[j], boxes[i])
    i, j = i[intersects], j[intersects]
    counts = np.bincount(i, minlength=len(boxes))
    result = np.where(counts == 0, -1, -2)
    certain = (counts[i] == 1) & sh.contains_properly(geometries[j], boxes[i])
    result[i[certain]] = j[certain]
    return result


def main():
    st = os.environ["REGION"]
    db = duckdb.connect(config={"threads": 2, "memory_limit": "2GB"})
    layers = {}
    for kind in ["county", "place"]:
        rows = db.execute(
            """select geoid,name,geometry from '.cache/boundaries.parquet'
            where st=? and kind=?""",
            [st, kind],
        ).fetchall()
        if not rows:
            raise ValueError("Missing boundary layer")
        geometries = sh.from_geojson([r[2] for r in rows])
        sh.prepare(geometries)
        layers[kind] = (sh.STRtree(geometries), geometries)
        if kind == "place":
            names = [(r[0], r[1]) for r in rows]
    # Only consider a place inside the interior of a single county of this
    # state. Keep a fallback for borders, invalid lines and polar regions.
    db.execute("""with lines as (select id, unnest(line::double[][]) p from '.cache/roads.parquet')
        select id,min(p[1]),min(p[2]),max(p[1]),max(p[2]) from lines group by id
        having min(p[2]) > -60 and max(p[2]) < 60 and max(p[1])-min(p[1]) < 1
        and max(p[2])-min(p[2]) < 1""")
    seen = kept = 0
    path = Path(".cache/road_areas.csv")
    with path.open("w") as f:
        w = csv.writer(f)
        w.writerow(["id", "place_code", "place_name"])
        while chunk := db.fetchmany(20000):
            seen += len(chunk)
            coords = np.array([r[1:] for r in chunk])
            boxes = sh.box(*(coords + [-margin, -margin, margin, margin]).T)
            county = classify(boxes, layers["county"])
            place = classify(boxes, layers["place"])
            for i in np.flatnonzero((county >= 0) & (place >= -1)):
                w.writerow(
                    [chunk[i][0], *(names[place[i]] if place[i] >= 0 else ("", ""))]
                )
                kept += 1
    print("Eligible sides", seen, "cached", kept, flush=True)


if __name__ == "__main__":
    main()
