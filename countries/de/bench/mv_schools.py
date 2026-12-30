"""Landkreis Ludwigslust-Parchim, dl-de/by-2-0. Agreement check only."""

import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

import pyproj

raw = Path(sys.argv[1]).read_bytes()
if (
    hashlib.sha256(raw).hexdigest()
    != "e1fb1eda61c48f9807152fc79cf93d910ff23cb267b2d284e1f519e3d4756e89"
):
    raise ValueError("Changed school directory")
transform = pyproj.Transformer.from_crs(25833, 4326, always_xy=True)
groups = defaultdict(set)
rows = ET.fromstring(raw).findall(".//{*}Schulen")
for r in rows:
    m = re.fullmatch(
        r"(.+?)\s+([1-9][0-9]{0,3}\s?[a-zA-Z]?)",
        (r.findtext("{*}Strasse_Nr") or "").strip(),
    )
    city = r.findtext("{*}Ort")
    z = r.findtext("{*}PLZ")
    if not m or not city or not re.fullmatch("[0-9]{5}", z or ""):
        continue
    point = r.find(".//{*}Point")
    if point.get("srsName") != "EPSG:25833":
        raise ValueError("Changed school CRS")
    lon, lat = transform.transform(*map(float, point.findtext("{*}pos").split()))
    if not (10 < lon < 14 and 52 < lat < 55):
        raise ValueError("Unexpected coordinates")
    groups[m[1], m[2], city, z].add((lat, lon))
sites = []
for (s, n, c, z), coords in sorted(groups.items()):
    if len(coords) != 1:
        continue
    lat, lon = next(iter(coords))
    sites.append(
        {
            "street": s,
            "number": n,
            "municipality": c,
            "plz": z,
            "lat": lat,
            "lon": lon,
            "state": "MV",
            "oid": None,
        }
    )
out = Path(".cache/mv-schools.json")
out.write_text(json.dumps(sites))
print(len(rows), len(groups), len(sites), hashlib.sha256(out.read_bytes()).hexdigest())
