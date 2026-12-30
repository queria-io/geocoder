"""Only label a numbered English designation inside one uniquely named built-up area."""

from collections import Counter
from pathlib import Path
import json
import re
from pyproj import Transformer
from shapely import STRtree, points, from_geojson, make_valid
from listings import ROOT, FILES, acquire

pins = json.loads(Path(__file__).with_name("bua.json").read_text())
FILES.update(pins)
codes = set()
names, polygons = [], []
for file in pins:
    page = json.loads(acquire(file).read_bytes())
    assert page["crs"]["properties"]["name"] == "EPSG:27700"
    for item in page["features"]:
        p = item["properties"]
        codes.add(p["BUA24CD"])
        name = (
            (p["BUA24NM"] or "")
            .upper()
            .replace("’", "")
            .replace("'", "")
            .replace(".", "")
        )
        names.append(" ".join(name.split()))
        polygon = from_geojson(json.dumps(item["geometry"]))
        polygons.append(polygon if polygon.is_valid else make_valid(polygon))
if len(codes) != 7147 or len(names) != len(codes):
    raise ValueError("Incomplete settlement snapshot")
unique = Counter(names)
tree = STRtree(polygons)
src = ROOT / "labels.jsonl"
rows = [json.loads(line) for line in src.open()]
english = [
    p for p in rows if p["country"] == "England" and not p["ref"].startswith("LLPG/")
]
assert len(english) == 36467 and not any(p["locality"] for p in english)
transform = Transformer.from_crs(4326, 27700, always_xy=True, allow_ballpark=False)
xy = transform.transform(
    [r["longitude"] for r in english], [r["latitude"] for r in english], errcheck=True
)
indices, areas = tree.query(points(*xy), predicate="within")
hits = Counter(indices)
for i, j in zip(indices, areas):
    if (
        hits[i] == 1
        and unique[names[j]] == 1
        and re.fullmatch("[A-Z][A-Z -]*", names[j])
    ):
        english[i]["locality"] = names[j]
counts = Counter((p["k"], p["locality"]) for p in rows)
for p in english:
    if counts[p["k"], p["locality"]] > 1:
        p["locality"] = ""
print("Unambiguous built-up area labels", sum(bool(p["locality"]) for p in english))
with (ROOT / "keys.jsonl").open("w") as out:
    for row in rows:
        print(json.dumps(row), file=out)
