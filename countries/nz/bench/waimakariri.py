"""Join council rating plots to orthophoto outlines without using index data."""

from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import unicodedata
from pyproj import Transformer
from shapely import Polygon, STRtree

kinds = {
    "91": "residential_single",
    "92": "residential_multi",
    "21": "lifestyle_single",
    "22": "lifestyle_multi",
}
project = Transformer.from_crs(2193, 4326, always_xy=True)


def features(folder):
    folder = Path(folder)
    key = (folder / "ready").read_text().strip()
    ids = []
    for path in sorted(folder.glob(key + "-*.json")):
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != path.with_suffix(".sha256").read_text():
            raise ValueError("Checksum mismatch")
        for f in json.loads(raw)["features"]:
            a = f["attributes"]
            ids.append(a["OBJECTID"])
            yield a, (f.get("geometry") or {}).get("rings", [])
    if hashlib.sha256(json.dumps(ids).encode()).hexdigest() != key:
        raise ValueError("Mismatched records")


def key(text):
    return re.sub("[^a-z0-9]", "", unicodedata.normalize("NFD", text.lower()))


def save(name, rows):
    raw = json.dumps(rows, ensure_ascii=False).encode()
    Path(name + ".json").write_bytes(raw)
    print(name, len(rows), hashlib.sha256(raw).hexdigest())


def build():
    rings, meta = [], []
    for a, parts in features("roofs"):
        if a["LICENSE"] != "https://creativecommons.org/licenses/by/4.0/":
            raise ValueError("Unexpected licence")
        for ring in parts:
            rings.append(Polygon(ring))
            meta.append((a["OBJECTID"], len(parts)))
    tree = STRtree(rings)
    rows = list(features("plots"))
    texts = Counter(key(a["StreetAddress"] or "") for a, _ in rows)
    counts = Counter()
    out = []
    for a, parts in rows:
        code = a["LandUse"]
        if code not in kinds:
            counts["other"] += 1
            continue
        street = (a["StreetAddress"] or "").strip()
        if not re.match(r"^\d", street) or not re.search(r"[a-zA-Z]", street):
            counts["unusable"] += 1
            continue
        if texts[key(street)] != 1:
            counts["duplicate"] += 1
            continue
        if len(parts) != 1:
            counts["complex"] += 1
            continue
        plot = Polygon(parts[0])
        if not plot.is_valid or not plot.contains(plot.centroid):
            counts["invalid"] += 1
            continue
        x, y, u, v = (int(t // 2000) for t in plot.bounds)
        if (x, y) != (u, v):
            counts["crossing"] += 1
            continue
        group = hashlib.sha256(f"wai-v1:{x}:{y}".encode()).digest()[0]
        lon, lat = project.transform(plot.centroid.x, plot.centroid.y)
        row = dict(
            id=a["OBJECTID"],
            address=street + ", Waimakariri District",
            kind=kinds[code],
            area="Waimakariri District",
            source="Canterbury Maps",
            lon=lon,
            lat=lat,
        )
        hits = tree.query(plot, predicate="intersects")
        roof = None
        if len(hits) == 1:
            i = hits[0]
            shape = tree.geometries[i]
            bid, n = meta[i]
            if (
                n == 1
                and shape.is_valid
                and plot.contains_properly(shape)
                and shape.contains(shape.centroid)
            ):
                lon, lat = project.transform(shape.centroid.x, shape.centroid.y)
                roof = dict(
                    row,
                    lon=lon,
                    lat=lat,
                    building_id=bid,
                    source="Canterbury Maps + WDC",
                )
        out.append(("dev" if group >= 64 else "check", row, roof))
    uses = Counter(r["building_id"] for _, _, r in out if r)
    print("excluded", dict(counts))
    for split in ("dev", "check"):
        selected = [(p, r) for fold, p, r in out if fold == split]
        save(split, [p for p, r in selected])
        save(
            split + "-roofs",
            [r for p, r in selected if r and uses[r["building_id"]] == 1],
        )


if __name__ == "__main__":
    build()
