"""Build a private building-level control, never an input to the index.

Contains information licensed under the Open Data Licence – The Corporation
of the City of Thunder Bay. https://www.thunderbay.ca/city-hall/thunder-bay-open-data/
"""
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re
import sys

from shapely.geometry import shape
from thunder_fetch import LAYERS

HASHES = {
    "Building": "29cebd364adcd33a4206a60487ea1a67dd7010ada3be4571d1de559d936f4817",
    "Municipal_Address": "b9f3fdc84ab96e9fa750480d2b1832a52d82203e5782e8917f31400707618f10",
}


def records(root, name):
    digest = hashlib.sha256()
    for path in sorted((root / (name + str(LAYERS[name][0]))).glob("*.json")):
        data = path.read_bytes()
        digest.update(data)
        yield from json.loads(data)["features"]
    if digest.hexdigest() != HASHES[name]:
        raise ValueError("Unexpected input edition or incomplete download")


def key(text):
    return re.sub("[^A-Z0-9]", "", text.upper())


def sha(text):
    return hashlib.sha256(("tb1|" + text).encode()).hexdigest()


def build(root):
    addresses = defaultdict(list)
    for row in records(root, "Municipal_Address"):
        p = row["properties"]
        if p["RSN"]:
            addresses[p["RSN"]].append(p)
    kinds = {"Single Family Dwelling": "single", "Multi-Family Dwelling": "multi"}
    buildings = defaultdict(list)
    for row in records(root, "Building"):
        p = row["properties"]
        if p["Prop_RSN"] and p["BLDGTYPE"] in kinds:
            buildings[p["Prop_RSN"]].append(row)
    stats = Counter(residential_keys=len(buildings), address_keys=len(addresses))
    candidates = []
    for rsn, group in buildings.items():
        if len(group) != 1 or len(addresses[rsn]) != 1:
            continue
        stats["one_to_one"] += 1
        a = addresses[rsn][0]
        b = group[0]["properties"]
        if b["Status"] not in (None, "Hand Digitized") or not group[0]["geometry"]:
            continue
        if not a["STREET"] or not a["ADDRESS_NUMBER"] or a["ADDRESS_NUMBER"] < 1:
            continue
        street = " ".join(a[k] for k in ("STREET", "ROWTYPE", "SPLITLOC") if a[k])
        label = f"{a['ADDRESS_NUMBER']} {street}"
        if a["ADDRESS_QUALIFIER"] or label != a["COMPLETE"]:
            continue
        poly = shape(group[0]["geometry"])
        if poly.geom_type != "Polygon" or not poly.is_valid or poly.is_empty:
            continue
        pt = poly.representative_point()
        if not (-90 < pt.x < -88 and 47 < pt.y < 49 and poly.contains(pt)):
            continue
        ident = sha(f"{rsn}|{b['OBJECTID']}|{a['OBJECTID']}")
        item = dict(source="ThunderBay", region="ON", city="Thunder Bay",
                    kind=kinds[b["BLDGTYPE"]], id=ident, lat=pt.y, lng=pt.x,
                    address=label + ", Thunder Bay, ON")
        candidates.append((key(label), (round(pt.x, 6), round(pt.y, 6)), key(street), item))
    counts = [Counter(c[i] for c in candidates) for i in (0, 1)]
    splits = {"dev": [], "holdout": []}
    for label, point, street, item in candidates:
        if counts[0][label] != 1 or counts[1][point] != 1:
            continue
        split = "holdout" if int(sha(street), 16) % 5 == 0 else "dev"
        splits[split].append(item)
        stats[split + "_" + item["kind"]] += 1
    result = dict(stats)
    for split, rows in splits.items():
        if not rows:
            raise ValueError("Empty split")
        data = "".join(json.dumps(r, sort_keys=True) + "\n" for r in sorted(rows, key=lambda r:r["id"]))
        Path(".cache", "tb-" + split + ".jsonl").write_bytes(data.encode())
        result[split] = {"n": len(rows), "sha256": hashlib.sha256(data.encode()).hexdigest()}
    return result


if __name__ == "__main__":
    print(json.dumps(build(Path(sys.argv[1])), indent=2))
