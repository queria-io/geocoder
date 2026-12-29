"""Create search aliases from administrative polygons, separately from the address release."""

import hashlib
import json
import subprocess
import time
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyproj
import shapely


def ring(element):
    return np.fromstring(element.findtext(".//{*}posList"), sep=" ").reshape(-1, 2)


def boundaries(path):
    with zipfile.ZipFile(path) as archive:
        root = ET.fromstring(archive.read("Verwaltungsgrenzen.gml"))
    if not root.find(".//{*}Envelope").get("srsName").endswith(":25832"):
        raise ValueError("Check neighborhood CRS")
    regions = root.findall(".//{*}Stadtteile")
    if len(regions) != 104:
        raise ValueError("Check district count")
    for district in regions:
        for poly in district.findall(".//{*}Polygon"):
            shape = shapely.Polygon(
                ring(poly.find("{*}exterior")),
                [ring(r) for r in poly.findall("{*}interior")],
            )
            if not shape.is_valid:
                raise ValueError("Invalid polygon")
            yield district.findtext("{*}Stadtteil"), shape


def aliases(db):
    lock = json.loads(Path("sources.json").read_text())["HH"]["boundaries"]
    path = Path(".cache/HH-boundaries.zip")
    if not path.exists():
        time.sleep(1.2)
        tmp = path.with_suffix(".part")
        subprocess.run(["curl", "-fsS", lock["url"], "-o", tmp], check=True)
        tmp.replace(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != lock["sha256"]:
        raise ValueError("Check district snapshot")
    names, polygons = zip(*boundaries(path), strict=True)
    rows = db.sql("select oid,lon,lat from '.cache/HH.parquet' order by oid").fetchall()
    oid, lon, lat = zip(*rows, strict=True)
    x, y = pyproj.Transformer.from_crs(4326, 25832, always_xy=True).transform(lon, lat)
    ids, regions = shapely.STRtree(polygons).query(
        shapely.points(x, y), predicate="within"
    )
    unique = np.bincount(ids, minlength=len(rows)) == 1
    labels = [None] * len(rows)
    for i, j in zip(ids, regions, strict=True):
        if unique[i]:
            labels[i] = "Hamburg-" + names[j]
    print("HH district keys", sum(unique), len(rows))
    table = pa.table({"oid": oid, "alias": labels})
    db.register("districts", table)
    db.execute("""copy (select h.* replace(coalesce(d.alias,h.locality) as locality)
        from '.cache/HH.parquet' h join districts d using(oid))
        to '.cache/HH-search.parquet' (format parquet,compression zstd)""")
