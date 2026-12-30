"""Tag development access observations with unambiguous EDIFC building use."""
from collections import Counter, defaultdict
import csv
import hashlib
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


def tile_features(key, tile):
    x,y = tile["tile"]
    parts = tile.get("parts")
    if parts is None:
        pages = [(key,tile_url(x,y),tile["sha256"])]
    else:
        # Never use the truncated parent, even for buildings it returned.
        if len(parts)!=4:
            raise ValueError("Expected four complete quadrants")
        pages = []
        for j,digest in enumerate(parts):
            a,b = x*500 + 250*(j%2), y*500 + 250*(j//2)
            url = f"{WFS}&bbox={a-5},{b-5},{a+255},{b+255},EPSG:32632"
            pages.append((f"{key}-{j}",url,digest))
    features = {}
    for name,url,digest in pages:
        fetch(name,url,digest)
        data = json.loads((cache/name).read_bytes())
        if (data.get("numberMatched")!=len(data["features"])
                or not data["crs"]["properties"]["name"].endswith("::32632")):
            raise ValueError("Incomplete building tile or unexpected CRS")
        for feature in data["features"]:
            uid = feature["properties"]["uuid"]
            if not uid or features.setdefault(uid,feature)!=feature:
                raise ValueError("Missing or conflicting building identity")
    return list(features.values())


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


def per_building(rows):
    """Choose a single access per footprint independently of either answer."""
    def rank(row):
        raw = {k:v for k,v in row[0].items() if k!="answers"}
        return hashlib.sha256(b"it-housing-42/" + json.dumps(raw,sort_keys=True).encode()).digest()
    groups = defaultdict(list)
    for row in rows:
        groups[row[2]].append(row)
    return [min(group,key=rank) for group in groups.values()]


def extra_tiles(cells, lock, count):
    used = {tuple(r["tile"]) for r in lock}
    return sorted(cells.keys()-used, key=lambda p:(-len(cells[p]),p))[:count]


def seat_control(row, seats):
    """Preserve the comparator's candidates and ranking, replacing only geometry."""
    if any(r["match_level"]!="municipality" for r in row["answers"]):
        raise ValueError("The control requires municipality-only answers")
    return dict(row, answers=[
        candidate | seats.get(candidate["codes"]["municipality"], {})
        for candidate in row["answers"]
    ])


def load_seats():
    seats = {}
    with (cache/"places.csv").open() as f:
        for r in csv.DictReader(f):
            if r["seat"]!="1":
                continue
            if r["code"] in seats:
                raise ValueError("More than one municipal seat")
            seats[r["code"]] = dict(latitude=round(float(r["y"]),7),
                                    longitude=round(float(r["x"]),7))
    return seats


def evaluate(paths, expanded=False):
    if expanded:
        repeat = cache/"strict-addok-extra-repeat-dev.json"
        paths = [cache/"it-dev.json", cache/"addok-dev.json",
                 cache/"it-extra-repeat-dev.json",
                 repeat if repeat.exists() else cache/"addok-extra-repeat-dev.json"]
    if len(paths) != (4 if expanded else 2):
        raise ValueError("Expected paired responses")
    left,right = ([row for path in paths[i::2] for row in json.loads(Path(path).read_bytes())]
                  for i in (0,1))
    if expanded:
        # Never pool confirmation cases or unfiltered coordinates.
        reference = [row for name in ("dev", "extra-repeat-dev")
                     for row in json.loads((cache/(name+".json")).read_bytes())]
        if [{k:v for k,v in r.items() if k!="answers"} for r in left] != reference:
            raise ValueError("Expected point-only development panels")
        if len({(r["code"],r["address"]) for r in reference})!=len(reference):
            raise ValueError("Duplicate address")
        if any(int(hashlib.sha256(("it-42/"+r["code"]).encode()).hexdigest(),16)%5==0
               for r in reference):
            raise ValueError("Held-out municipality")
    cells = defaultdict(list)
    for a,b in zip(left,right,strict=True):
        if {k:v for k,v in a.items() if k!="answers"} != {k:v for k,v in b.items() if k!="answers"}:
            raise ValueError("Unpaired access inputs")
        x,y = PROJECT(a["lon"],a["lat"])
        cells[int(x//500),int(y//500)].append((shapely.Point(x,y),a,b))
    lock = json.loads(Path("housing.json").read_bytes())
    keys = sorted(cells,key=lambda p:(-len(cells[p]),p))[:120]
    initial = len(lock)
    if expanded:
        extension = json.loads(Path("housing-more.json").read_bytes())
        if len(extension)!=120:
            raise ValueError("Incomplete housing extension")
        keys = [tuple(r["tile"]) for r in lock] + extra_tiles(cells,lock,len(extension))
        lock += extension
    if [row["tile"] for row in lock] != [list(k) for k in keys]:
        raise ValueError("Unexpected sample geography")
    groups = defaultdict(list)
    stats = Counter()
    footprint_ids = set()
    for i,(x,y) in enumerate(keys):
        key = f"edifc{i}" if i<initial else f"edifc-{x}-{y}"
        features = tile_features(key,lock[i])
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
    if expanded:
        groups["per_building"] = per_building(groups["within5"])
        seats = load_seats()
    result = dict(tiles=len(keys),observed=sum(stats.values()),buildings=len(footprint_ids),
                  categories=stats, cohorts={})
    for key,rows in sorted(groups.items()):
        result["cohorts"][key] = dict(buildings=len({r[2] for r in rows}),
            municipalities=len({r[0]["code"] for r in rows}),
            service=score([r[0] for r in rows]),addok=score([r[1] for r in rows]))
        if expanded:
            result["cohorts"][key]["fixed_order_seats"] = score(
                [seat_control(r[1],seats) for r in rows])
    return result


if __name__ == "__main__":
    print(json.dumps(evaluate(sys.argv[1:],expanded=sys.argv[1:]==["--expanded"]),indent=2))
