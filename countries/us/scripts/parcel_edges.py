"""Collect evidence for parcel street spellings before building the WI trial."""

import csv
import hashlib
import re
from collections import defaultdict

import pyproj
import shapefile
import shapely as sh

import feature_names
from wigaps import SITUS
from download import get, root

PINS = {"55031": "d85f97f5d3ea0fe8b9385ae4ae488cc1151b69cc4f1c3e1074794e48f65b729e"}


def supports(edge, number, zipcode):
    for side in ("L", "R"):
        if not zipcode or edge["ZIP" + side] != zipcode:
            continue
        try:
            a, b = (int(edge[side + x + "ADD"]) for x in ("FROM", "TO"))
        except (ValueError, TypeError):
            continue
        if min(a, b) <= number <= max(a, b) and (a % 2 != b % 2 or number % 2 == a % 2):
            return side
    return None


def stage(db, codes):
    selected = [root / "roads" / (code + ".parquet") for code in codes if code in PINS]
    feature_names.stage(selected)
    names = defaultdict(list)
    with (root / "names.csv").open() as f:
        for r in csv.DictReader(f):
            names[r["geoid"], r["tlid"]].append((r["linearid"], r["street"]))
    with (root / "frontage.csv").open("w") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["id", "street", "evidence"])
        for path in selected:
            collect(path.stem, db, names, writer)
            if path.stem in SITUS:
                source = root / f"wi12-{path.stem}-situs.csv"
                if hashlib.sha256(source.read_bytes()).hexdigest() != SITUS[path.stem]:
                    raise ValueError("Review the WLIP site spellings")
                with source.open() as sites:
                    writer.writerows(csv.reader(sites))


def collect(code, db, names, writer):
    archive = get(
        "edges-" + code + ".zip",
        f"https://www2.census.gov/geo/tiger/TIGER2026/EDGES/tl_2026_{code}_edges.zip",
    )
    if hashlib.sha256(archive.read_bytes()).hexdigest() != PINS[code]:
        raise ValueError("Review the EDGES release")
    base = root / ("wi12-" + code)
    project = pyproj.Transformer.from_crs(
        4269, pyproj.CRS.from_wkt(base.with_suffix(".prj").read_text()), always_xy=True
    )
    attributes = []
    lines = []
    with shapefile.Reader(str(archive)) as f:
        for r in f.iterShapeRecords():
            if (code, str(r.record.TLID)) in names:
                attributes.append(r.record)
                lines.append(sh.geometry.shape(r.shape.__geo_interface__))
    tree = sh.STRtree(sh.transform(lines, project.transform, interleaved=False))
    rows = db.execute(
        "select id,house,zip from points where starts_with(id,?) order by id",
        ["LOCAL:wi12-" + code + ":1200:"],
    ).fetchall()
    with shapefile.Reader(
        shp=str(base.with_suffix(".shp")), shx=str(base.with_suffix(".shx"))
    ) as parcels:
        for key, house, zipcode in rows:
            m = re.fullmatch(r"(\d+)[NSEW]?", house)
            if not m or not zipcode:
                continue
            shape = parcels.shape(int(key.split(":")[-1]) - 1)
            if not shape.shapeType:
                continue
            parcel = sh.geometry.shape(shape.__geo_interface__)
            if parcel.geom_type != "Polygon" or not parcel.is_valid or parcel.is_empty:
                continue
            hits = tree.query_nearest(parcel)
            if len(hits) != 1:
                continue
            edge = attributes[hits[0]]
            side = supports(edge, int(m[1]), zipcode)
            if side:
                for linear, name in names[code, str(edge.TLID)]:
                    writer.writerow(
                        [key, name, f"TIGER2026:{code}:{edge.TLID}{side}:{linear}"]
                    )
