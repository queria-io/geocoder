"""Offline, isolated WLIP parcel trial with ORNL USA Structures (CC BY 4.0)."""

from collections import Counter
import hashlib
import json
from pathlib import Path

import pyproj
import shapefile
import shapely as sh

PINS = json.loads(Path(__file__).with_suffix(".json").read_bytes())
CODES = ("55031", "55037", "55053", "55081")


def verify(root, codes=None):
    for name, digest in PINS.items():
        if codes and not any(code in name for code in codes):
            continue
        with (root / name).open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != digest:
                raise ValueError("Footprint trial input changed: " + name)


def choose(tree, parcel, origin=None):
    if parcel.geom_type != "Polygon" or not parcel.is_valid:
        return None
    hits = tree.query(parcel, predicate="intersects")
    if not len(hits) or (len(hits) > 1 and origin is None):
        return None
    dots = {}
    for i in hits:
        shape = tree.geometries[i]
        if (
            shape.geom_type != "Polygon"
            or not shape.is_valid
            or not parcel.contains_properly(shape)
        ):
            return None
        dots[int(i)] = shape.representative_point()
    if len(dots) == 1:
        return next(iter(dots))
    # Keep the nearest interior point only if it improves distance to every
    # candidate interior point. This cannot guarantee the actual roof location.
    winner = min(dots, key=lambda i: (origin.distance(dots[i]), i))
    if all(dots[winner].distance(p) < origin.distance(p) for p in dots.values()):
        return winner
    return None


def matches(root, code, wanted, grouped):
    key = "wi12-" + code
    src = pyproj.CRS.from_wkt((root / (key + ".prj")).read_text())
    project = pyproj.Transformer.from_crs(4326, src, always_xy=True)
    inverse = pyproj.Transformer.from_crs(src, 4326, always_xy=True)
    features = []
    for name in PINS:
        if name.startswith("roof-" + code + "-"):
            features.extend(json.loads((root / name).read_bytes())["features"])
    geometries = [sh.geometry.shape(r["geometry"]) for r in features]
    tree = sh.STRtree(sh.transform(geometries, project.transform, interleaved=False))
    pairs = []
    with shapefile.Reader(
        shp=str(root / (key + ".shp")), shx=str(root / (key + ".shx"))
    ) as reader:
        for n, raw in enumerate(reader.iterShapes(), 1):
            if n not in wanted or not raw.shapeType:
                continue
            parcel = sh.geometry.shape(raw.__geo_interface__)
            site, lng, lat = wanted[n]
            origin = sh.Point(*project.transform(lng, lat)) if grouped else None
            i = choose(tree, parcel, origin)
            if i is None:
                continue
            a = features[i]["properties"]
            if a["SOURCE"] != "ORNL" or a["FIPS"] != code or not a["BUILD_ID"]:
                raise ValueError("Invalid building source")
            p = tree.geometries[i].representative_point()
            pairs.append((site, str(a["BUILD_ID"]), *inverse.transform(p.x, p.y)))
    counts = Counter(b for _, b, _, _ in pairs)
    return [pair for pair in pairs if counts[pair[1]] == 1]


def stage(db, root, codes, grouped):
    verify(root, codes)
    pairs = []
    for code in codes:
        prefix = "LOCAL:wi12-" + code + ":1200:"
        ids = db.execute(
            "select id,lng,lat from points where starts_with(id,?)", [prefix]
        ).fetchall()
        wanted = {int(row[0].split(":")[-1]): row for row in ids}
        found = matches(root, code, wanted, grouped)
        if not found:
            raise ValueError("No supported sites")
        print(code, len(found), "interior footprints")
        pairs.extend(found)
    db.execute(
        "create temp table footprints as select unnest(?) id,unnest(?) building,unnest(?) x,unnest(?) y",
        list(zip(*pairs, strict=True)),
    )
    db.execute("""copy (select p.* replace (
      coalesce(f.x,p.lng) as lng,coalesce(f.y,p.lat) as lat,
      if(f.id is null,p.placement,'Interior footprint (inferred)') as placement,
      if(f.id is null,p.provider,p.provider||' + ORNL / FEMA USA Structures (CC BY 4.0), interior point from '||f.building) as provider)
      from points p left join footprints f using(id)) to '.cache/points.parquet' (format parquet)""")


def fetch():
    from functools import partial
    from urllib.parse import urlencode
    import download
    import wibulk

    if (download.root / "points/st=WI").exists():
        raise ValueError("Use an isolated build with no Wisconsin NAD inputs")
    for code in CODES:
        key = wibulk.register(code)
        if not (download.root / ("sites-" + key + ".parquet")).exists():
            wibulk.build(key, partial(wibulk.fetch, polygons=True))
    layer = "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0/query?"
    for name in PINS:
        if not name.startswith("roof-"):
            continue
        _, code, offset = name.split("-")
        query = dict(
            where=f"FIPS='{code}' AND SOURCE='ORNL'",
            outFields="OBJECTID,BUILD_ID,FIPS,SOURCE,OUTBLDG,PRIM_OCC",
            outSR=4326,
            orderByFields="OBJECTID ASC",
            returnGeometry="true",
            resultOffset=offset,
            resultRecordCount=2000,
            f="geojson",
        )
        download.get(name, layer + urlencode(query, safe=","))
    verify(download.root)


if __name__ == "__main__":
    fetch()
