"""Copyright © 2024 SEMCOG. All Rights Reserved. Reproduction or Use Without Permission is Prohibited.

The notice covers the referenced building data. Do not commit source records.
"""

import urllib.parse, json, hashlib, random, re
import shapely
from sample import root, assign
from download import get

layer = "https://gis.semcog.org/server/rest/services/Hosted/Buildings_2024/FeatureServer/2/query?"
ids = random.Random(2026122904).sample(range(1, 1742761), 6000)
seen = set()
groups = {"dev": [], "check": []}
for i in range(30):
    args = dict(
        f="geojson",
        objectIds=",".join(map(str, ids[i * 200 : i * 200 + 200])),
        where="build_type=81 AND housing_units=1 AND demolished IS NULL AND address IS NOT NULL",
        outFields="objectid,address,zipcode,source,build_type,housing_units",
        outSR=4326,
        returnGeometry="true",
    )
    obj = json.load(
        open(
            get(f"lakes-{i:02}.geojson", layer + urllib.parse.urlencode(args, safe=","))
        )
    )
    if obj.get("error"):
        raise ValueError(obj["error"]["code"])
    rows = groups["dev" if i < 12 else "check"]
    for x in obj["features"]:
        p = x["properties"]
        if (
            p["source"] not in ("NEARMAP", "OAKLAND", "SANBORN", "SEMCOG")
            or p["build_type"] != 81
            or p["housing_units"] != 1
        ):
            continue
        road = (p["address"] or "").strip()
        z = str(p["zipcode"] or "").strip()
        if not road or "|" in road or not re.fullmatch(r"\d{5}", z):
            continue
        key = re.sub("[^0-9A-Z]", "", road.upper() + z)
        if key in seen or not x["geometry"]:
            continue
        g = shapely.geometry.shape(x["geometry"])
        if g.geom_type != "Polygon" or not g.is_valid or g.is_empty:
            continue
        seen.add(key)
        c = g.centroid if g.contains(g.centroid) else g.representative_point()
        rows.append(
            dict(
                id=hashlib.sha256(("lakes" + str(p["objectid"])).encode()).hexdigest(),
                address=f"{road}, MI {z}",
                lat=c.y,
                lng=c.x,
                state="MI",
                pattern="number" if re.match(r"^\d+ ", road) else "other",
            )
        )
    print(i, len(obj["features"]), len(rows), flush=True)
for split, rows in groups.items():
    if not rows:
        raise ValueError("No eligible observations")
    assign(rows)
    path = root / f"lakes-{split}.json"
    path.write_text(json.dumps(rows))
    print(split, len(rows), hashlib.sha256(path.read_bytes()).hexdigest())
