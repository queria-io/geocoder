"""Tag development access observations with unambiguous EDIFC building use."""
from collections import Counter, defaultdict
import json
from pathlib import Path
import sys

from pyproj import Transformer
import shapely

from score import score
sys.path.insert(0,"scripts")
from sources import cache, fetch

WFS = ("https://geoservices.csi.it/ms/wfs/taims/rp-01/taimswfs/bdtre_imm?"
       "service=WFS&version=2.0.0&request=GetFeature&typeNames=edifc&count=1000&outputFormat=geojson")
PROJECT = Transformer.from_crs(4326,32632,always_xy=True).transform


def tile_url(x,y):
    return f"{WFS}&bbox={500*x-5},{500*y-5},{500*x+505},{500*y+505},EPSG:32632"


def label(point, tree, buildings):
    # Test all uses before filtering. A nearby shop must not be silently ignored.
    candidates = tree.query(point, predicate="dwithin", distance=5)
    if len(candidates) != 1:
        return "multiple" if len(candidates) else "none", None
    i = candidates[0]
    p = buildings[i]
    if p["edifc_stat"] != "costruito" or p["edifc_uso"] not in ("residenziale","abitativa"):
        return "other", None
    if not tree.geometries[i].is_valid:
        return "invalid", None
    return ("covered" if tree.geometries[i].covers(point) else "near"), p


def evaluate(paths):
    left,right = [json.loads(Path(p).read_bytes()) for p in paths]
    cells = defaultdict(list)
    for a,b in zip(left,right,strict=True):
        if {k:v for k,v in a.items() if k!="answers"} != {k:v for k,v in b.items() if k!="answers"}:
            raise ValueError("Unpaired access inputs")
        x,y = PROJECT(a["lon"],a["lat"])
        cells[int(x//500),int(y//500)].append((shapely.Point(x,y),a,b))
    lock = json.loads(Path("housing.json").read_bytes())
    keys = sorted(cells,key=lambda p:(-len(cells[p]),p))[:120]
    if [row["tile"] for row in lock] != [list(k) for k in keys]:
        raise ValueError("Unexpected sample geography")
    groups = defaultdict(list)
    stats = Counter()
    footprint_ids = set()
    for i,(x,y) in enumerate(keys):
        key = f"edifc{i}"
        fetch(key,tile_url(x,y),lock[i]["sha256"])
        data = json.loads((cache/key).read_bytes())
        features = data["features"]
        if data["numberMatched"] != len(features) or not data["crs"]["properties"]["name"].endswith("::32632"):
            raise ValueError("Incomplete building tile or unexpected CRS")
        buildings = [f["properties"] for f in features]
        footprint_ids.update(p["uuid"] for p in buildings)
        tree = shapely.STRtree([shapely.geometry.shape(f["geometry"]) for f in features])
        for point,a,b in cells[x,y]:
            category,p = label(point,tree,buildings)
            stats[category]+=1
            if p is not None:
                row = (a,b,p["uuid"])
                groups[category].append(row)
                groups["within5"].append(row)
                groups["type/"+str(p["edifc_ty"])].append(row)
    result = dict(tiles=len(keys),observed=sum(stats.values()),buildings=len(footprint_ids),
                  categories=stats, cohorts={})
    for key,rows in sorted(groups.items()):
        result["cohorts"][key] = dict(buildings=len({r[2] for r in rows}),
            municipalities=len({r[0]["code"] for r in rows}),
            service=score([r[0] for r in rows]),addok=score([r[1] for r in rows]))
    return result


if __name__ == "__main__":
    print(json.dumps(evaluate(sys.argv[1:]),indent=2))
