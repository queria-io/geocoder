"""Frozen external property-centre check. Never join to address indexes."""
import hashlib
import json
import re
from collections import defaultdict, Counter
from pathlib import Path
from waimakariri import key, project, save

manifest = json.loads(Path("qldc-manifest.json").read_bytes())
folder = Path("private") / manifest["revision"]
by_property = defaultdict(set)
by_address = defaultdict(set)
by_point = defaultdict(set)
ids = set()
for name, digest in manifest["files"].items():
    raw = (folder / name).read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Invalid snapshot")
    for f in json.loads(raw):
        a, g = f["attributes"], f.get("geometry") or {}
        ids.add(a["OBJECTID"])
        prop = str(a["PROPERTY_NO"]).strip()
        text = " ".join(a["PHYSADDRESS"].split())
        point = (g.get("x"), g.get("y"))
        by_property[prop].add((text, point))
        by_address[key(text)].add(prop)
        by_point[point].add(prop)
if len(ids) != manifest["count"]:
    raise ValueError("Incomplete snapshot")
rows = []
area = "Queenstown-Lakes District"
for prop, versions in by_property.items():
    if not prop or len(versions) != 1:
        continue
    text, point = next(iter(versions))
    if (len(by_address[key(text)]) != 1 or len(by_point[point]) != 1 or None in point
        or not re.match(r"^\d", text) or not re.search("[a-zA-Z]", text)):
        continue
    lon, lat = project.transform(*point, errcheck=True)
    if not (167 <= lon < 170 and -46 < lat <= -44):
        continue
    rows.append(dict(id=prop, address=text, area=area, lat=lat, lon=lon,
                     kind="property_centre", source="QLDC Building Consents"))
rows.sort(key=lambda r: hashlib.sha256(("nz-m:" + r["id"]).encode()).digest())
print(len(by_property), len(rows), Counter(r["address"].count(",") for r in rows))
save("qldc", rows)
save("panel-qldc", rows[:500])
