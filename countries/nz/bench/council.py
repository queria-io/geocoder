"""Compare two input forms on the same council records. No register joins."""
import argparse
from collections import Counter
import hashlib
import re
from shapely import Polygon
from waimakariri import features, kinds, key, project, save

parser = argparse.ArgumentParser()
parser.add_argument("district", choices=["Christchurch", "Timaru", "Waimate", "Mackenzie", "Kaikoura"])
parser.add_argument("plots")
args = parser.parse_args()
area = args.district + (" City" if args.district == "Christchurch" else " District")
labels = Counter()
streets = Counter()
eligible = []
for a, rings in features(args.plots):
    road = (a["StreetAddress"] or "").strip()
    loc = (a["LocalityName"] or "").strip()
    label = (key(road), key(loc))
    labels[label] += 1
    streets[label[0]] += 1
    if (not label[0] or a["LandUse"] not in kinds or len(rings) != 1
        or not re.match(r"^\d", road) or not re.search(r"[A-Za-z]", road)):
        continue
    poly = Polygon(rings[0])
    if not poly.is_valid or not poly.contains(poly.centroid):
        continue
    lon, lat = project.transform(poly.centroid.x, poly.centroid.y, errcheck=True)
    eligible.append((label, a["OBJECTID"], road, loc, lat, lon, kinds[a["LandUse"]]))
eligible.sort(key=lambda r: hashlib.sha256(f"nz-council-l:{r[1]}".encode()).digest())
rows = [r for r in eligible if r[0][1] and labels[r[0]] == 1]
raw = [r for r in eligible if streets[r[0][0]] == 1][:5000]
save("raw-area", [
    dict(id=i, address=f"{road}, {area}", area=area, kind=kind, lat=lat, lon=lon,
         source="Canterbury Maps")
    for _, i, road, _, lat, lon, kind in raw
])
print(area, sum(labels.values()), len(eligible), len(rows))
for name, cohort in (("sample", rows[:5000]), ("repeated", [r for r in rows if streets[r[0][0]] > 1])):
    if not cohort:
        continue
    for use_place in [False, True]:
        data = [
            dict(id=i, address=", ".join([road, loc, area] if use_place else [road, area]),
                 area=area, kind=kind, lat=lat, lon=lon, source="Canterbury Maps")
            for _, i, road, loc, lat, lon, kind in cohort
        ]
        save(name + ("-place" if use_place else "-area"), data)
