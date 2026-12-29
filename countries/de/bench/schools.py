"""Hannover map-symbol diagnostic. Never use directory coordinates or contact fields."""

import csv
import hashlib
import json
import re
import sys
import time
import zipfile
from pathlib import Path

import pyproj
import requests

# Measured circle centers on two adjoining 3200 x 2800 pixel crops at 35%.
# Source: © Landeshauptstadt Hannover (2026), CC BY 4.0. Digitized here.
# Keys are public school directory IDs without NI- and the -0 duplicate suffix.
north = [
    (65158, 790, 37),
    (5083, 458, 241),
    (5113, 635, 243),
    (80299, 579, 322),
    (65134, 338, 441),
    (30211, 446, 450),
    (30016, 690, 469),
    (65018, 945, 433),
    (80019, 973, 431),
    (24417, 779, 507),
    (30089, 869, 537),
    (65067, 864, 568),
    (5046, 897, 566),
    (6439, 805, 622),
    (60112, 807, 649),
    (65031, 565, 608),
    (30053, 655, 679),
    (5095, 962, 720),
    (5435, 350, 817),
    (65456, 187, 857),
    (5058, 331, 861),
    (5009, 211, 927),
    (5228, 583, 912),
]
south = [
    (5241, 422, 61),
    (65146, 486, 93),
    (80007, 370, 137),
    (65092, 845, 135),
    (5307, 963, 125),
    (30417, 1023, 284),
    (30119, 544, 282),
    (65183, 550, 305),
    (65006, 916, 342),
    (65225, 934, 380),
    (5344, 658, 547),
    (30375, 558, 607),
    (30491, 237, 616),
    (60124, 439, 710),
    (5368, 142, 793),
    (30454, 1074, 735),
]
cache = Path(".cache")
directory = cache / "school-strings.json"
if not directory.exists():
    url = "https://raw.githubusercontent.com/Datenschule/schulscraper-data/master/schools/niedersachsen.csv"
    time.sleep(1.2)
    with requests.get(url, stream=True, timeout=60, allow_redirects=False) as response:
        response.raise_for_status()
        checksum = hashlib.sha256()

        def lines():
            for line in response.iter_lines():
                checksum.update(line + b"\n")
                yield line.decode() + "\n"

        selected = {
            r["id"]: r["address"]
            for r in csv.DictReader(lines())
            if r["id"] in {f"NI-{i}-0" for i, _, _ in north + south}
        }
        if (
            checksum.hexdigest()
            != "a9c9c9e5838fb0628c9ee0d12a9dfb9e531c6120d50bdb0d4b55cc9be75e84ef"
        ):
            raise ValueError("Check the school directory version")
        directory.write_text(json.dumps(selected, sort_keys=True))
addresses = json.loads(directory.read_text())
src = Path(sys.argv[1])
with src.open("rb") as stream:
    if (
        hashlib.file_digest(stream, "sha256").hexdigest()
        != "e81520a383c72ba708dd53178d6610d85847207fc7d4febafb1637f74fb1dd29"
    ):
        raise ValueError("Review the new survey before changing the map lock")
with zipfile.ZipFile(src) as z:
    dx, rx, ry, dy, x0, y0 = map(float, z.read("SKH20_Schulstandorte.jgw").split())
    assert rx == ry == 0
transform = pyproj.Transformer.from_crs(25832, 4326, always_xy=True)
sites = []
for y, points in [(3400, north), (6200, south)]:
    for i, u, v in points:
        key = f"NI-{i}-0"
        address = " ".join(addresses[key].split())
        match = re.fullmatch(r"(.+) (\d+[a-zA-Z]?), (\d{5}) Hannover", address)
        if not match:
            raise ValueError("Check address format for " + key)
        street, number, plz = match.groups()
        lon, lat = transform.transform(
            x0 + (4400 + u / 0.35) * dx, y0 + (y + v / 0.35) * dy
        )
        sites.append(
            {
                "oid": key,
                "state": "NI",
                "municipality": "Hannover",
                "street": street,
                "number": number,
                "plz": plz,
                "lon": lon,
                "lat": lat,
            }
        )
assert len({(r["street"], r["number"]) for r in sites}) == len(sites)
out = cache / "schools-ni.json"
out.write_text(json.dumps(sites, ensure_ascii=False))
print(
    len(sites),
    hashlib.sha256(out.read_bytes()).hexdigest(),
    [
        (round(min(r[k] for r in sites), 4), round(max(r[k] for r in sites), 4))
        for k in ["lon", "lat"]
    ],
)
