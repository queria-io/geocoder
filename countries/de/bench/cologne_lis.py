"""Proximity only. City permit features have no joinable street or house fields."""

import hashlib
import json
import math
import sys
from pathlib import Path

import pyarrow.parquet as pq
from pyproj import Transformer

source = Path(sys.argv[1])
cache = Path(".cache")
xy = Transformer.from_crs(4326, 25832, always_xy=True)
points = []
for name, digest in [
    ("bis49kw", "bf4ed1254fa2d3063842c50ecc35ea14950cd7437f89d49bbef883f78c6ec5e5"),
    ("bis149kw", "12c11df9765354c5db5c20a5ea755f10246df93035c70e645cb8cae41808d8f1"),
    ("ueber149kw", "b91abe3845efb6049127d05da428d71cf37f02f71158254e28332c31dadfdfb1"),
]:
    raw = (source / ("lis" + name)).read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Changed municipal layer")
    for feature in json.loads(raw)["features"]:
        g = feature["geometry"]
        assert g["type"] == "Point"
        e, n = g["coordinates"]
        assert 300000 < e < 400000 and 5600000 < n < 5700000
        points.append((e, n))


def load(name):
    return json.loads((cache / name).read_text())


labels = load("registry-street.json")
before = load("evidence-before.ids")[-len(labels) :]
after = load("evidence-expanded.ids")[-len(labels) :]
target = [
    hit[3:]
    for r, old, hit in zip(labels, before, after, strict=True)
    if r[1:3] == ["NW", "Köln"] and not old and hit and hit.startswith("NW:")
]
assert len(target) == 1
rows = pq.read_table(
    cache / "NW.parquet", columns=["lon", "lat"], filters=[("oid", "=", target[0])]
).to_pylist()
assert len(rows) == 1
pred = xy.transform(rows[0]["lon"], rows[0]["lat"])
d = [math.dist(pred, p) for p in points]
print(
    "features",
    len(points),
    "distinct locations",
    len(set(points)),
    "nearest_m",
    round(min(d)),
    "within_100m",
    sum(v <= 100 for v in d),
)
