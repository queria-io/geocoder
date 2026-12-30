"""Disambiguate names only when all current sites agree on one LINZ polygon."""
from collections import defaultdict
import hashlib
import json
from pathlib import Path


def resolve(db, manifest, revision):
    import shapely

    manifest = Path(manifest)
    info = json.loads(manifest.read_bytes())
    if info["revision"] != str(revision):
        raise ValueError("Mismatched locality revision")
    shapes = {}
    for filename, digest in info["files"].items():
        raw = (manifest.parent / filename).read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError("Invalid geometry checksum")
        data = json.loads(raw)
        if data["spatialReference"]["wkid"] != 4326:
            raise ValueError("Expected WGS84")
        for feature in data["features"]:
            rings = feature["geometry"]["rings"]
            shape = shapely.build_area(shapely.MultiLineString(rings))
            if not shape.is_valid or shape.is_empty:
                raise ValueError("Invalid locality")
            shapes[feature["attributes"]["id"]] = shape
    groups = defaultdict(list)
    for name, area, i in db.execute("select name, territorial_authority, id from districts where copies>1").fetchall():
        groups[name, area].append(i)
    if set(shapes) != {i for ids in groups.values() for i in ids} or len(shapes) != info["count"]:
        raise ValueError("Incomplete locality set")
    rows = db.execute("""
        select suburb_locality, p.territorial_authority, list(longitude), list(latitude)
        from read_parquet(getvariable('points')) p
        semi join districts d on d.name=p.suburb_locality and d.copies>1
         and d.territorial_authority=p.territorial_authority
        where address_lifecycle='Current'
        group by all
    """).fetchall()
    for name, area, xs, ys in rows:
        polygons = {i: shapes[i] for i in groups[name, area]}
        matches = [i for i, shape in polygons.items() if shapely.intersects_xy(shape, xs, ys).any()]
        if len(matches) == 1 and shapely.contains_xy(polygons[matches[0]], xs, ys).all():
            db.execute("insert into resolved values (?, ?, ?)", [name, area, matches[0]])
    print("Duplicate groups with sites / resolved", len(rows), db.execute("select count(*) from resolved").fetchone()[0])
