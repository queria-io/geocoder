"""External geographic confirmation. Build and score without index joins."""

import argparse
import json
import hashlib
import re
from collections import Counter, defaultdict
from pathlib import Path

from pyproj import Transformer
from shapely import Polygon, Point
from waimakariri import features, kinds, key, project, save


parser = argparse.ArgumentParser()
parser.add_argument("--round", choices=["J", "K"], default="J")
parser.add_argument("--reserve", action="store_true")
parser.add_argument("files", nargs="*")
args = parser.parse_args()
districts = {
    "J": (("Kaikoura", "Mackenzie", "Waimate"), ("Ashburton", "Hurunui")),
    "K": (("Timaru",), ("Selwyn", "Waitaki")),
}[args.round][args.reserve]


def cohort():
    rows = []
    for district in districts:
        area = district + " District"
        items = list(features(district.lower() + "/plots"))
        labels = Counter(key(a["StreetAddress"] or "") for a, _ in items)
        for a, rings in items:
            street = (a["StreetAddress"] or "").strip()
            if (
                a["LandUse"] not in kinds
                or len(rings) != 1
                or not re.match(r"^\d", street)
                or not re.search(r"[A-Za-z]", street)
                or labels[key(street)] != 1
            ):
                continue
            poly = Polygon(rings[0])
            if not poly.is_valid or not poly.contains(poly.centroid):
                continue
            lon, lat = project.transform(poly.centroid.x, poly.centroid.y)
            rows.append(
                dict(
                    id=a["OBJECTID"],
                    address=street + ", " + area,
                    area=area,
                    lat=lat,
                    lon=lon,
                    kind=kinds[a["LandUse"]],
                    source="Canterbury Maps",
                )
            )
    save("external", rows)
    panel = []
    for district in districts:
        group = [r for r in rows if r["area"] == district + " District"]
        panel.extend(
            sorted(
                group,
                key=lambda t: hashlib.sha256(f"nz-j1:{t['id']}".encode()).digest(),
            )[:250]
        )
    save("panel", panel)


def score(file, predictions):
    rows = json.loads(Path(file).read_bytes())
    answers = json.loads(Path(predictions).read_bytes())
    if len(rows) != len(answers):
        raise ValueError("Unpaired data")
    wanted = {(r["area"], r["id"]) for r in rows}
    polygons = {}
    for district in districts:
        for a, rings in features(district.lower() + "/plots"):
            k = (district + " District", a["OBJECTID"])
            if k in wanted:
                polygons[k] = Polygon(rings[0])
    project_back = Transformer.from_crs(4326, 2193, always_xy=True)
    groups = defaultdict(Counter)
    for row, hits in zip(rows, answers):
        plot = polygons[row["area"], row["id"]]
        p = (
            Point(*project_back.transform(hits[0]["longitude"], hits[0]["latitude"]))
            if hits
            else None
        )
        for label in ("all", row["area"], row["kind"]):
            c = groups[label]
            c["n"] += 1
            if p is None:
                continue
            c["answered"] += 1
            c["covered"] += int(plot.covers(p))
            c["within25"] += int(plot.distance(p) <= 25)
            c["within100"] += int(plot.distance(p) <= 100)
            c["far_center_inside"] += int(
                plot.centroid.distance(p) > 100 and plot.covers(p)
            )
            c["over1000"] += int(plot.distance(p) > 1000)
    print(json.dumps(groups, indent=2))


if __name__ == "__main__":
    if not args.files:
        cohort()
    else:
        score(*args.files)
