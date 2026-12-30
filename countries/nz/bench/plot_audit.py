"""After scoring only. Emit aggregate diagnostics, never training examples."""

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import duckdb
from shapely import Polygon, Point, STRtree
from pyproj import Transformer
from waimakariri import features, key

project = Transformer.from_crs(4326, 2193, always_xy=True)


def read(path):
    return json.loads(Path(path).read_bytes())


sample, predictions, register = sys.argv[1:4]
truth, answers = read(sample), read(predictions)
if len(truth) != len(answers):
    raise ValueError("Unpaired data")
groups = defaultdict(list)
for t, hits in zip(truth, answers):
    groups[t["area"]].append((t, hits))

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.read_parquet(register).create_view("sites")
report = {}
for area, rows in groups.items():
    plots = {
        a["OBJECTID"]: rings
        for a, rings in features(area.split()[0].lower() + "/plots")
    }
    sites = db.execute(
        """select full_address_number,full_road_name,longitude,latitude
        from sites where address_lifecycle='Current'
        and lower(strip_accents(territorial_authority))=lower(strip_accents(?))
        order by address_id""",
        [area],
    ).fetchall()
    if not sites:
        raise ValueError("Empty district")
    points = [Point(*project.transform(x, y, errcheck=True)) for _, _, x, y in sites]
    tree = STRtree(points)
    result = Counter()
    controls = 0
    for t, hits in rows:
        if hits:
            if hits[0].get("coordinates_level") == "address_point":
                controls += bool(len(tree.query(Polygon(plots[t["id"]][0]), predicate="covers")))
            continue
        result["missing"] += 1
        plot = Polygon(plots[t["id"]][0])
        inside = tree.query(plot, predicate="covers")
        if not len(inside):
            result["no_point_inside"] += 1
            continue
        number, _, street = t["address"].strip().partition(" ")
        token = number.casefold()
        same = [
            i for i in inside
            if token and (sites[i][0] or "").casefold() == token
        ]
        if not same:
            result["other_number_inside"] += 1
        elif any(
            sites[i][1] and key(street).startswith(key(sites[i][1])) for i in same
        ):
            result["same_number_road_prefix_inside"] += 1
        else:
            result["same_number_other_road_text_inside"] += 1
    if not controls:
        raise ValueError("No positive spatial controls in district")
    result["answered_point_plots_with_register_point"] = controls
    report[area] = result
print(json.dumps(report, indent=2))
