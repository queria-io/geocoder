"""Audit school symbols and marks against ALKIS. Never feed this into search.
© GeoBasis-DE/M-V 2026, modified. See BENCHMARK.md.
"""

import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from math import ceil
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

cache = Path(".cache")
sites = json.loads((cache / "mv-schools.json").read_text())
roofs = json.loads((cache / "roofs-mv.json").read_text())
base = Path(sys.argv[1])
to_xy = Transformer.from_crs(4326, 25833, always_xy=True)


def point(r):
    return Point(*to_xy.transform(r["lon"], r["lat"]))


def key(r):
    return tuple(r[k] for k in ("street", "number", "municipality", "plz"))


def canonical(s):
    m = re.fullmatch(r"([^,]+?) (\d{1,4} ?[a-z]?)", s.casefold())
    if not m:
        return None
    street = re.sub(r"[^a-z0-9äöü]", "", m[1])
    return re.sub("str$", "strasse", street), m[2].replace(" ", "")


def ring(el):
    v = list(map(float, el.findtext(".//{*}posList").split()))
    return list(zip(v[::2], v[1::2], strict=True))


def read(path):
    raw = path.read_bytes()
    hashes.update(hashlib.sha256(raw).hexdigest().encode())
    root = ET.fromstring(raw)
    if (
        root.get("numberMatched") != root.get("numberReturned")
        or root.get("numberMatched") is None
    ):
        raise ValueError("Incomplete WFS")
    for el in root.findall(".//{*}GebaeudeBauwerk"):
        if "schul" not in el.findtext("{*}funktion", "").lower():
            continue
        label = el.findtext("{*}lagebeztxt")
        if not label:
            continue
        g = unary_union(
            [
                Polygon(
                    ring(p.find("{*}exterior")),
                    [ring(h) for h in p.findall("{*}interior")],
                )
                for p in el.findall(".//{*}Polygon")
            ]
        )
        if not g.is_valid or g.is_empty:
            raise ValueError("Invalid geometry")
        if canonical(label):
            yield canonical(label), g


hashes = hashlib.sha256()
extra = list(read(base / "boizb"))
marks = {key(r): point(r) for r in roofs}
stats = Counter()
accepted = []
identified = {}
for i, row in enumerate(sites):
    items = list(read(base / f"mvsb{i}"))
    if row["municipality"] == "Boizenburg/Elbe":
        items += extra
    label = canonical(row["street"] + " " + row["number"])
    if not label:
        raise ValueError("Unsupported school address")
    matched = [g for addr, g in items if addr == label]
    geom = unary_union(matched) if matched else None
    if geom is not None:
        identified[i] = geom
        stats["directory outside 100 m"] += int(geom.distance(point(row)) > 100)
    mark = marks.get(key(row))
    if mark is not None:
        if geom is not None and geom.distance(mark) > 100:
            stats["mark >100 m from matching school"] += 1
            stats["also within 10 m of other school"] += int(
                any(g.distance(mark) <= 10 for a, g in items if a != label)
            )
        if geom is not None and geom.covers(mark):
            stats["mark inside matching building"] += 1
            accepted.append(i)
        elif any(g.covers(mark) for addr, g in items if addr != label):
            stats["mark inside differently addressed school"] += 1
        elif geom is not None:
            stats["mark outside matched footprint"] += 1
        else:
            stats["no matching footprint"] += 1
print("WFS digest", hashes.hexdigest())
print("directory / exact school footprint", len(sites), len(identified))
print(dict(stats))
queries = [
    r["street"] + " " + r["number"] + ", " + r["plz"] + " " + r["municipality"]
    for r in sites
]
digest = hashlib.sha256(
    json.dumps(queries, ensure_ascii=False, separators=(",", ":")).encode()
).hexdigest()
for system in ["de", "spelling", "nominatim"]:
    output = json.loads((cache / f"mv-schools-plain-{system}.points").read_text())
    if output["digest"] != digest or len(output["points"]) != len(sites):
        raise ValueError("Different inputs")
    pts = [Point(*to_xy.transform(*p[:2])) if p else None for p in output["points"]]
    for kind, refs in [
        ("school footprint", identified),
        ("confirmed roof", {i: marks[key(sites[i])] for i in accepted}),
    ]:
        ds = sorted(
            ref.distance(pts[i]) for i, ref in refs.items() if pts[i] is not None
        )
        print(
            system,
            kind,
            "n / answers / inside / <=25 / <=100 / median / p95",
            len(refs),
            len(ds),
            *[sum(d <= t for d in ds) for t in [0, 25, 100]],
            *[round(ds[ceil(f * len(ds)) - 1], 1) if ds else "-" for f in [0.5, 0.95]],
        )
    print(
        system,
        "directory outliers, m to matched building",
        [
            (i, round(g.distance(pts[i]), 1))
            for i, g in identified.items()
            if g.distance(point(sites[i])) > 100 and pts[i] is not None
        ],
    )
