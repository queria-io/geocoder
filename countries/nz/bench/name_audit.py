"""Post-score check of additional names on duplicated canonical names."""
from collections import Counter
import hashlib
import json
from pathlib import Path
import sys

import duckdb
import shapely
from waimakariri import key

points, places, manifest, sample, before, after = map(Path, sys.argv[1:])
db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.read_parquet(str(points)).create_view("points")
db.read_parquet(str(places)).create_view("places")
info = json.loads(manifest.read_bytes())
shapes = {}
for filename, digest in info["files"].items():
    raw = (manifest.parent / filename).read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Bad checksum")
    for f in json.loads(raw)["features"]:
        shapes[f["attributes"]["id"]] = shapely.build_area(shapely.MultiLineString(f["geometry"]["rings"]))
rows, old, new = [json.loads(p.read_bytes()) for p in (sample, before, after)]
ids = [r["id"] for r in rows]
records = db.execute("""
with expanded as (
 select id,name,additional_name,trim(unnest(string_split(territorial_authority,','))) area from places
)
select address_id, id, additional_name from points join expanded
on name=suburb_locality and area=territorial_authority where address_id in (select unnest(?))
""", [ids]).fetchall()
links = {}
for i, region, alternatives in records:
    links.setdefault(i, {})[region] = {key(s) for s in (alternatives or "").split(",")}
out = Counter()
for row, a, b in zip(rows, old, new, strict=True):
    if len(links[row["id"]]) == 1:
        continue
    label = key(row["address"].split(",")[-2])
    valid = [i for i, labels in links[row["id"]].items() if label in labels and
             shapely.contains_xy(shapes[i], row["lon"], row["lat"])]
    group = "supported" if len(valid) == 1 else "unverified"
    out[group] += 1
    for system, hits in [("before", a), ("after", b)]:
        if hits:
            out[group + "_" + system] += 1
            if hits[0].get("locality_id") in valid:
                out[group + "_" + system + "_verified_id"] += 1
print(json.dumps(out, indent=2))
