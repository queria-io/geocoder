"""Visual checks on public school roofs. No address-index or comparator data."""

import hashlib
import json
from pathlib import Path

import pyproj

# Auszug aus den Geodaten des Landesamtes für Geoinformation und
# Landesvermessung Niedersachsen, © 2022, www.lgln.de, dl-de/by-2-0.
# Coordinates digitized on 2022-05-08 DOP20 RGB. See BENCHMARK.md.
# Zero-based school-map record and column, row in a 320 m square at 1 m/px.
readings = [
    (0, 183, 149),
    (1, 140, 180),
    (2, 161, 175),
    (3, 163, 166),
    (4, 189, 167),
    (6, 149, 177),
    (9, 177, 154),
    (16, 144, 190),
    (18, 173, 171),
    (19, 166, 143),
    (21, 167, 156),
    (23, 174, 178),
    (25, 157, 175),
    (26, 188, 158),
    (27, 182, 151),
    (31, 163, 148),
    (32, 164, 152),
    (33, 162, 149),
    (34, 174, 177),
    (35, 194, 149),
    (36, 139, 176),
    (37, 165, 159),
    (38, 171, 145),
]
cache = Path(".cache")
src = (cache / "schools-ni.json").read_bytes()
if (
    hashlib.sha256(src).hexdigest()
    != "e2a0a4eab8f81fd73b22204c84d053044eef5d8f51f37f5d138f42b1e5b0da44"
):
    raise ValueError("Check the school map and record order")
schools = json.loads(src)
forward = pyproj.Transformer.from_crs(4326, 25832, always_xy=True)
inverse = pyproj.Transformer.from_crs(25832, 4326, always_xy=True)
out = []
for idx, u, v in readings:
    site = schools[idx].copy()
    x, y = forward.transform(site["lon"], site["lat"])
    site["lon"], site["lat"] = inverse.transform(
        round(x) + u - 159.5, round(y) + 159.5 - v
    )
    out.append(site)
assert len(set(row["oid"] for row in out)) == len(out)
blob = json.dumps(out, ensure_ascii=False).encode()
(cache / "roofs-ni.json").write_bytes(blob)
print(len(out), hashlib.sha256(blob).hexdigest())
