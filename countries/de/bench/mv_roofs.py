"""Evaluation only. WMS mv_dop © GeoBasis-DE/M-V 2026, CC BY 4.0 (derived).
Offsets on 300 x 300 JPEGs, 1 m/px, from top left. No address lookup.
"""

import hashlib
import json
import sys
from pathlib import Path

from pyproj import Transformer

raw = Path(".cache/mv-schools.json").read_bytes()
if (
    hashlib.sha256(raw).hexdigest()
    != "e737fcad3775a2ccfcf7b291195a0f271353db87282b6104dd6581627ea5ae1b"
):
    raise ValueError("Unexpected panel")
data = json.loads(raw)
if len(sys.argv) > 1:
    root = Path(sys.argv[1])
    hashes = "".join(
        hashlib.sha256((root / f"dopmv{i}.jpg").read_bytes()).hexdigest()
        for i in range(len(data))
    )
    if (
        hashlib.sha256(hashes.encode()).hexdigest()
        != "3346c20fdb0b7dceef8cea5fad8e670ac911288bb83d76469502927012f4a9c9"
    ):
        raise ValueError("Imagery changed. Recheck the roof marks.")
to_grid = Transformer.from_crs(4326, 25833, always_xy=True)
to_geo = Transformer.from_crs(25833, 4326, always_xy=True)
pixels = {
    1: (164, 145),
    4: (154, 130),
    5: (148, 142),
    6: (138, 145),
    7: (64, 196),
    8: (157, 147),
    9: (164, 192),
    11: (154, 139),
    12: (137, 165),
    15: (121, 123),
    16: (151, 150),
    17: (176, 138),
    18: (137, 154),
    19: (127, 131),
    22: (164, 111),
    23: (157, 128),
    24: (134, 120),
    25: (152, 141),
    28: (164, 138),
    29: (134, 183),
    30: (142, 144),
    31: (143, 134),
    35: (157, 153),
    36: (138, 135),
    41: (144, 152),
    43: (176, 137),
    45: (153, 169),
    46: (157, 183),
    47: (177, 132),
    48: (163, 140),
    51: (183, 142),
    52: (162, 137),
    53: (107, 157),
    55: (151, 181),
    56: (158, 149),
    58: (131, 160),
    63: (160, 130),
    65: (101, 137),
    66: (130, 114),
    68: (196, 97),
    69: (162, 141),
    70: (160, 160),
    71: (144, 142),
    72: (140, 156),
    74: (156, 150),
    75: (145, 171),
}
rows = []
for i, (u, v) in pixels.items():
    r = data[i]
    x, y = map(round, to_grid.transform(r["lon"], r["lat"]))
    lon, lat = to_geo.transform(x - 150 + u + 0.5, y + 150 - v - 0.5)
    rows.append(dict(r, lat=lat, lon=lon))
Path(".cache/roofs-mv.json").write_text(json.dumps(rows))
print(len(rows))
