"""Project attributed, unaddressed dwelling locations onto rural road sides."""

import hashlib
import os
import json
import math
import re
import sys
from collections import defaultdict
from urllib.parse import urlencode

import duckdb
import numpy as np
import shapefile
import shapely as sh
from download import get, root, states
from features import build, layer, verified
from storage import connect, save

folder = root / "rural"


def dwellings(county, receipts):
    offset = 0
    previous = -1
    cursor = False
    for page in range(1000):
        args = {
            "where": f"FIPS='{county}' AND OCC_CLS='Residential'",
            "outFields": "OBJECTID,BUILD_ID,PRIM_OCC,SQMETERS,LONGITUDE,LATITUDE,IMAGE_NAME,SOURCE",
            "orderByFields": "OBJECTID",
            "resultType": "standard",
            "resultRecordCount": 32000,
            "resultOffset": offset,
            "returnGeometry": "false",
            "f": "json",
        }
        # Some large offsets fail on the service. Resume after the last
        # observed ID and still verify strict ordering across the boundary.
        for mode in ("cursor",) if cursor else ("offset", "cursor"):
            name = f"bld-{county}-{page:03}"
            if mode == "cursor":
                cursor = True
                name += "-cursor"
                args["where"] += f" AND OBJECTID>{previous}"
                args["resultOffset"] = 0
            url = layer + "/query?" + urlencode(args)
            path = get(name, url)
            receipt = verified(path, url)
            obj = json.loads(path.read_bytes())
            if "error" not in obj:
                break
            if obj["error"]["code"] != 400 or not offset or mode == "cursor":
                raise ValueError("Building query failed")
        rows = obj["features"]
        receipts.append(dict(receipt, rows=len(rows)))
        for item in rows:
            r = item["attributes"]
            if r["OBJECTID"] <= previous:
                raise ValueError("Unordered building pages")
            previous = r["OBJECTID"]
            if (
                r["SOURCE"] == "ORNL"
                and r["IMAGE_NAME"]
                and r["BUILD_ID"]
                and r["PRIM_OCC"] == "Single Family Dwelling"
            ):
                yield [
                    r[k] for k in ("LONGITUDE", "LATITUDE", "BUILD_ID", "IMAGE_NAME")
                ]
        if not obj.get("exceededTransferLimit"):
            return
        if not rows:
            break
        offset += len(rows)
    raise ValueError("Incomplete building pages")


def assign(roads, roofs):
    # One metric approximation per county. Ignore ambiguous intersections.
    scale = np.array(
        [111195 * math.cos(math.radians(np.mean([r[1] for r in roofs]))), 111195]
    )
    points = sh.points(np.array([r[:2] for r in roofs]) * scale)
    lines = np.array([sh.LineString(np.asarray(line) * scale) for _, line in roads])
    idx, nearest = sh.STRtree(lines).query_nearest(points)
    unique = np.bincount(idx, minlength=len(points))[idx] == 1
    seg = lines[nearest]
    pos = sh.line_locate_point(seg, points[idx])
    foot = sh.line_interpolate_point(seg, pos)
    nxt = sh.line_interpolate_point(seg, pos + 1)
    dx, dy = (sh.get_coordinates(nxt) - sh.get_coordinates(foot)).T
    px, py = (sh.get_coordinates(points[idx]) - sh.get_coordinates(foot)).T
    cross = dx * py - dy * px
    sides = defaultdict(list)
    for j in np.flatnonzero(unique & (pos > 0) & (pos < sh.length(seg)) & (cross != 0)):
        key = roads[nearest[j]][0] + ("L" if cross[j] > 0 else "R")
        sides[key].append(roofs[idx[j]])
    return sides


def footprint_dwellings(db, county, receipts):
    path = build("structures", county)
    receipts.extend(json.loads(path.with_suffix(".json").read_text())["sources"])
    return db.execute(
        """select longitude::double, latitude::double, build_id::bigint, image_name
      from read_parquet(?) where occ_cls='Residential'
      and prim_occ='Single Family Dwelling' and longitude is not null and latitude is not null
      order by objectid::bigint""",
        [str(path)],
    ).fetchall()


def project(db, county, rural, client, block_meta):
    receipts = []
    if os.getenv("USE_FOOTPRINTS") == "1":
        roofs = footprint_dwellings(db, county, receipts)
    else:
        roofs = list(dwellings(county, receipts))
    inside = []
    if roofs and rural:
        points = sh.points([r[:2] for r in roofs])
        inside = sh.STRtree(rural).query(points, predicate="within")[0]
    path = root / "roads" / (county + ".parquet")
    roads = db.execute(
        "select distinct left(id,-1),line from read_parquet(?) order by 1", [str(path)]
    ).fetchall()
    sides = (
        assign(
            [(k, json.loads(line)) for k, line in roads],
            [roofs[i] for i in np.unique(inside)],
        )
        if roads and len(inside)
        else {}
    )
    dest = folder / (county + ".parquet")
    db.execute("create or replace temp table sides(id varchar, roofs varchar)")
    if sides:
        db.executemany(
            "insert into sides values (?,?)",
            [(k, json.dumps(v, separators=(",", ":"))) for k, v in sides.items()],
        )
    db.execute(
        f"copy (select * from sides order by id) to '{dest}' (format parquet, compression zstd)"
    )
    receipt = dest.with_suffix(".json")
    meta = {
        "county": county,
        "pages": receipts,
        "blocks": block_meta,
        "roads": hashlib.sha256(path.read_bytes()).hexdigest(),
        "rows": sum(map(len, sides.values())),
        "sides": len(sides),
        "sha256": hashlib.sha256(dest.read_bytes()).hexdigest(),
    }
    receipt.write_text(json.dumps(meta))
    if client:
        for file in (dest, receipt):
            save(client, file, f"rural/{meta['sha256']}/{file.name}")
    print(county, meta["rows"], len(sides), flush=True)


if __name__ == "__main__":
    folder.mkdir(exist_ok=True)
    db = duckdb.connect(config={"threads": 2, "memory_limit": "2GB"})
    client = connect()
    counties = set(sys.argv[1:])
    if not counties or not all(re.fullmatch(r"\d{5}", c) for c in counties):
        raise ValueError("Supply county FIPS codes")
    for code in sorted({c[:2] for c in counties}):
        name = states()[code].lower() + "-block.zip"
        path = get(
            name,
            f"https://www2.census.gov/geo/tiger/TIGER2025/TABBLOCK20/tl_2025_{code}_tabblock20.zip",
        )
        meta = json.loads((root / (name + ".json")).read_text())
        rural = defaultdict(list)
        with shapefile.Reader(str(path)) as f:
            for r in f.iterRecords(fields=["COUNTYFP20", "UR20"]):
                c = code + r.COUNTYFP20
                if c in counties and r.UR20 == "R":
                    rural[c].append(sh.geometry.shape(f.shape(r.oid).__geo_interface__))
        for c in sorted(counties):
            if c.startswith(code):
                project(db, c, rural[c], client, meta)
