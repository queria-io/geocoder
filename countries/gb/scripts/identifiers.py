"""Join unique council outline identifiers to existing English designation points."""

from collections import Counter
import json
from pathlib import Path
import re

from pyproj import Transformer
from shapely.geometry import Point, Polygon
from listings import ROOT, FILES, acquire

pins = json.loads(Path(__file__).with_name("links.json").read_text())
FILES.update(pins)
points = {}
for line in (ROOT / "keys.jsonl").open():
    row = json.loads(line)
    if row["country"] == "England" and not row["ref"].startswith("LLPG/"):
        points[row["ref"]] = row
rows = []
for file in pins:
    page = json.loads(acquire(file).read_bytes())
    if page["spatialReference"]["wkid"] != 27700:
        raise ValueError("Unexpected CRS")
    for item in page["features"]:
        a = item["attributes"]
        raw = str(a.get("uprns", a.get("UPRN")) or "").strip()
        rows.append(
            (
                file[:3],
                a["OBJECTID"],
                str(a["listed_building"]).strip(),
                raw,
                item.get("geometry"),
                a.get("end_date"),
            )
        )
if Counter(r[0] for r in rows) != {"cdc": 3000, "hdc": 1747, "dbc": 186} or len(
    {r[:2] for r in rows}
) != len(rows):
    raise ValueError("Incomplete or duplicated outline page")
ids = Counter(token.lstrip("0") for r in rows for token in re.findall("[0-9]+", r[3]))
refs = Counter(r[2].rstrip(".") for r in rows)
transform = Transformer.from_crs(4326, 27700, always_xy=True, allow_ballpark=False)
linked = {}
for council, oid, ref, raw, geometry, end in rows:
    if end or not geometry or refs[ref] != 1 or ref not in points:
        continue
    uprn = raw.lstrip("0")
    if not re.fullmatch("[1-9][0-9]{0,11}", uprn) or ids[uprn] != 1:
        continue
    rings = geometry.get("rings", [])
    if len(rings) != 1:
        continue
    poly = Polygon(rings[0])
    p = points[ref]
    xy = Point(transform.transform(p["longitude"], p["latitude"], errcheck=True))
    if not poly.is_valid or poly.distance(xy) > 1:
        continue
    linked[ref] = dict(council=council, object_id=oid, uprn=uprn)
print("Linked designations", Counter(x["council"] for x in linked.values()))
with Path(".cache/outlines.ts").open("w") as out:
    out.write(
        "export const outlines: Record<string, { council: 'dbc' | 'cdc' | 'hdc', object_id: number, uprn: string }> = "
    )
    json.dump(linked, out, sort_keys=True)
    out.write(";\n")
(ROOT / "linked.json").write_text(json.dumps(linked, sort_keys=True))
