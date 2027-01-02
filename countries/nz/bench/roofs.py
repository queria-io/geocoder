"""Private sensitivity audit. Never join predictions or register points to select roofs."""

import collections
import glob
import hashlib
import json
from pathlib import Path
import sys

import duckdb
from shapely import Polygon, STRtree
from pyproj import Transformer


def load_roofs(folder):
    db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
    result = db.execute(
        """
        select building_id,rings_nztm,capture_method,territorial_authority
        from read_parquet(?) order by building_id""",
        [str(folder / "*/outlines.parquet")],
    )
    roofs, metadata = [], []
    for building_id, rings, method, district in result.fetchall():
        # Keep all parts as blockers even if a roof is unsuitable as a target.
        for ring in rings:
            roofs.append(Polygon(ring))
            metadata.append((building_id, method, district, len(rings)))
    return STRtree(roofs), metadata


def audit(split, index, metadata):
    prefix = "north" if split == "north" else "st"
    rows = json.loads(Path(split + ".json").read_bytes())
    ids = {t["id"] for t in rows}
    plots = {}
    for file in glob.glob(prefix + "-*.geo"):
        for f in json.loads(Path(file).read_bytes())["features"]:
            oid = f["attributes"]["OBJECTID"]
            if oid in ids:
                plots[oid] = Polygon(f["geometry"]["rings"][0])
    transform = Transformer.from_crs(2193, 4326, always_xy=True)
    counts = collections.Counter()
    targets = {}
    for row in rows:
        plot = plots[row["id"]]
        hits = index.query(plot, predicate="intersects")
        if len(hits) != 1:
            counts["multiple" if len(hits) else "none"] += 1
            continue
        i = hits[0]
        geom = index.geometries[i]
        bid, method, district, parts = metadata[i]
        if (
            parts != 1
            or not geom.is_valid
            or not plot.contains_properly(geom)
            or not geom.contains(geom.centroid)
            or method not in ("Feature Extraction", "Trace Orthophotography")
        ):
            counts["excluded"] += 1
            continue
        lon, lat = transform.transform(geom.centroid.x, geom.centroid.y)
        targets[row["id"]] = dict(
            row,
            lon=lon,
            lat=lat,
            building_id=bid,
            roof_district=district,
            source=row["source"] + "+LINZ roof",
        )
    freq = collections.Counter(t["building_id"] for t in targets.values())
    mask = [
        i
        for i, t in enumerate(rows)
        if t["id"] in targets and freq[targets[t["id"]]["building_id"]] == 1
    ]
    for name, data in [
        ("indices", mask),
        ("plots", [rows[i] for i in mask]),
        ("roofs", [targets[rows[i]["id"]] for i in mask]),
    ]:
        raw = json.dumps(data, ensure_ascii=False).encode()
        Path(split + "-" + name + ".json").write_bytes(raw)
        print(split, name, len(data), hashlib.sha256(raw).hexdigest())
    print(split, dict(counts), "repeated", len(targets) - len(mask))


if __name__ == "__main__":
    tree, meta = load_roofs(Path(sys.argv[1]))
    for sample in ("dev", "north"):
        audit(sample, tree, meta)
