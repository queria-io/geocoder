"""Assign administrative codes by strict containment in both DFG layers."""

import hashlib
import json
import shutil
import sqlite3
import subprocess
import tempfile
import time
import zipfile
from contextlib import closing
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
import pyproj
import shapely

CACHE = Path(".cache")


def verified_zip(lock):
    path = CACHE / "MV-boundaries.zip"
    if not path.exists():
        time.sleep(1.2)
        tmp = path.with_suffix(".part")
        subprocess.run(["curl", "-fsS", lock["url"], "-o", tmp], check=True)
        if hashlib.sha256(tmp.read_bytes()).hexdigest() != lock["sha256"]:
            raise ValueError("Review new MV boundary release")
        tmp.replace(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != lock["sha256"]:
        raise ValueError("Unexpected MV boundaries")
    return path


def polygons(db, table, columns):
    if db.execute(
        "select srs_id from gpkg_geometry_columns where table_name=?", (table,)
    ).fetchall() != [(25833,)]:
        raise ValueError("Unexpected CRS")
    blobs = []
    attrs = []
    for blob, *row in db.execute(f"select geom,{columns} from {table} order by fid"):
        # Pinned GeoPackage binary layout: little endian and XY envelope.
        if blob[:8] != b"GP\x00\x03\xe9\x64\x00\x00":
            raise ValueError("Unexpected GeoPackage header")
        blobs.append(blob[40:])
        attrs.append(row)
    shapes = shapely.from_wkb(blobs)
    if not shapely.is_valid(shapes).all():
        raise ValueError("Invalid DFG boundary")
    return shapes, attrs


def assign(tree, shapes):
    poly, point = tree.query(shapes, predicate="contains")
    index = np.full(len(tree.geometries), -1, dtype=int)
    index[point] = poly
    index[np.bincount(point, minlength=len(index)) != 1] = -1
    return index


def join(points, db):
    x, y = pyproj.Transformer.from_crs(4326, 25833, always_xy=True).transform(
        points["lon"].to_numpy(), points["lat"].to_numpy()
    )
    tree = shapely.STRtree(shapely.points(x, y))
    cadastral, districts = polygons(
        db, "Gemarkungen", "ID_GMK,GMK_NAME,ID_GMD,GMD_NAME,KREIS_NAME"
    )
    admin, towns = polygons(db, "Gemeinden", "ID_GMD,GMD_NAME,KREIS_NAME")
    if len(districts) != 3533 or len(towns) != 724:
        raise ValueError("Unexpected DFG counts")
    d = assign(tree, cadastral)
    t = assign(tree, admin)
    out = []
    for i, (locality, county, old) in enumerate(
        zip(
            *(
                points[name].to_pylist()
                for name in ("locality", "district", "municipality")
            ),
            strict=True,
        )
    ):
        if d[i] < 0 or t[i] < 0:
            out.append((old, None, None))
            continue
        gmk, label, ags, name, region = districts[d[i]]
        town = name.split(",")[0]
        if (
            towns[t[i]] != [ags, name, region]
            or label != locality
            or county != region
            or (old and old != town)
        ):
            out.append((old, None, None))
            continue
        out.append((town, str(ags), str(gmk)))
    municipality, codes, ids = zip(*out, strict=True)
    print(
        "MV",
        len(out),
        "unique polygons",
        int(sum(d >= 0)),
        int(sum(t >= 0)),
        "verified",
        len(out) - codes.count(None),
        "municipalities",
        len(set(codes) - {None}),
        "districts",
        len(set(ids) - {None}),
    )
    return (
        points.set_column(
            points.schema.get_field_index("municipality"),
            "municipality",
            pa.array(municipality),
        )
        .append_column("ags", pa.array(codes, type=pa.string()))
        .append_column("gmk", pa.array(ids, type=pa.string()))
    )


def project():
    source = json.loads(Path("sources.json").read_text())["MV"]
    lock = source["boundaries"]
    points = pq.read_table(CACHE / "MV.parquet")
    if points.num_rows != source["rows"] or set(
        points["sha256"].unique().to_pylist()
    ) != {source["sha256"]}:
        raise ValueError("Check source MV projection")
    archive = verified_zip(lock)
    with tempfile.TemporaryDirectory(dir=CACHE) as td, zipfile.ZipFile(archive) as z:
        path = Path(td) / "dfg.gpkg"
        with z.open(lock["member"]) as src, path.open("wb") as dst:
            shutil.copyfileobj(src, dst)
        with closing(
            sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
        ) as db:
            enriched = join(points, db).replace_schema_metadata(
                {"dfg_sha256": lock["sha256"]}
            )
    dest = CACHE / "MV-admin.parquet"
    pq.write_table(enriched, dest.with_suffix(".part"), compression="zstd")
    dest.with_suffix(".part").replace(dest)


if __name__ == "__main__":
    project()
