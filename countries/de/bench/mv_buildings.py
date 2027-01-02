"""Local evaluation only. Derived ALKIS polygons © GeoBasis-DE/M-V 2026."""

import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from math import ceil
from pathlib import Path

from pyproj import Transformer
from shapely import STRtree
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

raw = Path(sys.argv[1]).read_bytes()
if (
    hashlib.sha256(raw).hexdigest()
    != "ba1e63548e54d72e2b7bba14e48df6ade94c71d1c2d92db96d320d9874e23864"
):
    raise ValueError("Unexpected building snapshot")
root = ET.fromstring(raw)
if root.get("numberMatched") != root.get("numberReturned"):
    raise ValueError("Truncated WFS")
to_xy = Transformer.from_crs(4326, 25833, always_xy=True)


def ring(el):
    coords = list(map(float, el.findtext(".//{*}posList").split()))
    return list(zip(coords[::2], coords[1::2], strict=True))


groups = defaultdict(list)
schools = {}
for el in root.findall(".//{*}GebaeudeBauwerk"):
    if el.findtext("{*}gmdschl") != "13076014":
        continue
    use = el.findtext("{*}funktion")
    if use not in ("Wohnhaus", "Allgemein bildende Schule"):
        continue
    if not el.findtext("{*}lagebeztxt"):
        continue
    shape = unary_union(
        [
            Polygon(
                ring(p.find("{*}exterior")), [ring(h) for h in p.findall("{*}interior")]
            )
            for p in el.findall(".//{*}Polygon")
        ]
    )
    if not shape.is_valid or shape.is_empty:
        raise ValueError("Bad geometry")
    if use == "Wohnhaus":
        label = el.findtext("{*}lagebeztxt")
        m = re.fullmatch(r"([^,]+?) (\d{1,4} ?[a-z]?(?:, \d{1,4} ?[a-z]?)*)", label)
        if not m:
            raise ValueError("Unexpected residential label")
        for number in m[2].split(", "):
            groups[m[1] + " " + number].append((shape, label))
    elif el.findtext("{*}name"):
        schools[el.findtext("{*}name")] = (shape, el.findtext("{*}lagebeztxt"))

rows = []
labels = []
polygons = {}
for address, shapes in sorted(groups.items()):
    m = re.fullmatch(r"(.+?) (\d{1,4} ?[a-zA-Z]?)", address)
    if not m or len(shapes) != 1:
        continue
    shape, label = shapes[0]
    polygons[label] = shape
    labels.append(label)
    rows.append(
        {
            "street": m[1],
            "number": m[2],
            "municipality": "Boizenburg/Elbe",
            "plz": "19258",
            "state": "MV",
        }
    )
print(
    "residential polygons / address keys / retained",
    len(polygons),
    len(groups),
    len(rows),
)
cache = Path(".cache")
(cache / "homes-mv.json").write_text(json.dumps(rows))
sites = json.loads((cache / "mv-schools.json").read_text())
school_ids = {}
for name, (shape, addr) in sorted(schools.items()):
    s, number = addr.rsplit(" ", 1)
    matches = [
        (i, r)
        for i, r in enumerate(sites)
        if r["municipality"] == "Boizenburg/Elbe"
        and r["street"].replace("Straße", "Str.") == s
        and r["number"] == number
    ]
    [(idx, row)] = matches
    school_ids[name] = idx
    d = shape.distance(Point(*to_xy.transform(row["lon"], row["lat"])))
    print(name, idx, "symbol to footprint", round(d), "area", round(shape.area))
if "--report" not in sys.argv:
    sys.exit()


def paired(panel, mode, n):
    records = sites if panel == "mv-schools" else rows
    queries = [
        r["street"]
        + " "
        + r["number"]
        + ", "
        + ("" if mode == "nozip" else r["plz"] + " ")
        + (r["municipality"].split("/")[0] if mode == "short" else r["municipality"])
        for r in records
    ]
    digest = hashlib.sha256(
        json.dumps(queries, ensure_ascii=False, separators=(",", ":")).encode()
    ).hexdigest()
    outputs = [
        json.loads((cache / f"{panel}-{mode}-{s}.points").read_text())
        for s in ["de", "nominatim"]
    ]
    if any(x["digest"] != digest for x in outputs) or any(
        len(x["points"]) != n for x in outputs
    ):
        raise ValueError("Different inputs")
    return [
        [(Point(*to_xy.transform(*p[:2])), p[2]) if p else None for p in x["points"]]
        for x in outputs
    ]


for system, pts in zip(
    ["de", "nominatim"], paired("mv-schools", "plain", len(sites)), strict=True
):
    print(
        system,
        "school point to named building m",
        [round(schools[k][0].distance(pts[i][0]), 1) for k, i in school_ids.items()],
    )
shapes = list(polygons.values())
tree = STRtree(shapes)
marks = defaultdict(list)
count = 0
mark_file = cache / "roof-marks.txt"
if (
    mark_file.exists()
    and hashlib.sha256(mark_file.read_bytes()).hexdigest()
    != "117420ff59c71ced776ffc5b449ace1220184e7224d319a5b965220718bfbda9"
):
    raise ValueError("Changed roof sample")
for line in mark_file.read_text().splitlines() if mark_file.exists() else []:
    k, *coords = map(int, line.split())
    x, y = 215250 + 250 * (k % 5), 5922900 + 250 * (k // 5)
    for u, v in zip(coords[::2], coords[1::2], strict=True):
        count += 1
        p = Point(x + (u + 0.5) / 2, y + 250 - (v + 0.5) / 2)
        ids = tree.query(p, predicate="within")
        if len(ids) == 1:
            marks[int(ids[0])].append(p)
marked = {list(polygons)[i]: a[0] for i, a in marks.items() if len(a) == 1}
roofs = {i: marked[label] for i, label in enumerate(labels) if label in marked}
print("marks / distinct roofs / addresses", count, len(marked), len(roofs))
by_building = defaultdict(list)
for i, label in enumerate(labels):
    by_building[label].append(i)


def grouped(mode, system, pts):
    # Require all listed numbers of a building to meet the threshold.
    inside = 0
    roof_worst = []
    for label, ids in by_building.items():
        if any(pts[i] is None for i in ids):
            continue
        inside += int(all(polygons[label].covers(pts[i][0]) for i in ids))
        if label in marked:
            roof_worst.append(max(marked[label].distance(pts[i][0]) for i in ids))
    print(
        mode,
        system,
        "all numbers inside / buildings",
        inside,
        len(by_building),
        "all within 25 m / 50 m / roofs",
        *[sum(d <= t for d in roof_worst) for t in [25, 50]],
        len(marked),
    )


def stats(label, refs, pts):
    ds = sorted(g.distance(pts[i][0]) for i, g in refs.items() if pts[i])
    print(
        label,
        len(refs),
        len(ds),
        sum(pts[i][1] for i in refs if pts[i]),
        *[sum(d <= t for d in ds) for t in [0, 10, 25, 50, 100]],
        *[round(ds[ceil(len(ds) * q) - 1], 1) if ds else "-" for q in [0.5, 0.95]],
    )


print("mode system ref n answered number inside <=10 <=25 <=50 <=100 median p95")
for mode in ["plain", "nozip", "short"]:
    results = paired("homes-mv", mode, len(rows))
    for label, pts in zip(["de", "nominatim"], results, strict=True):
        grouped(mode, label, pts)
        for kind, refs in [
            ("shape", {i: polygons[l] for i, l in enumerate(labels)}),
            ("multi", {i: polygons[l] for i, l in enumerate(labels) if "," in l}),
            ("roof", roofs),
            ("roof-single", {i: g for i, g in roofs.items() if "," not in labels[i]}),
            ("roof-multi", {i: g for i, g in roofs.items() if "," in labels[i]}),
        ]:
            if not refs:
                continue
            stats(f"{mode} {label} {kind}", refs, pts)
            stats(
                f"{mode} {label} {kind}-paired",
                {i: g for i, g in refs.items() if all(ps[i] for ps in results)},
                pts,
            )
