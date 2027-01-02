"""Evaluation only. Contains information licenced under the Open Government Licence—Halifax."""
import hashlib
import json
import shutil
import sys
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = "https://services2.arcgis.com/11XBiaBYA9Ep0yNJ/arcgis/rest/services/"
LAYERS = {
    "BuildingDetails": ("BUILDING_CLASSIFICATION='Residential' AND BUILDING_USE='RESIDENTIAL'",
                        "ObjectId,BUILDING_ID,CIVIC_NUMBER,STREET_NAME,STREET_TYPE,COMMUNITY_NAME,DWELLING_UNITS"),
    "Buildings": ("SACC='PH' AND FCODE='BLDG' AND SOURCE IN ('NSGC','HRMDM','HRMGIS')",
                  "OBJECTID,BL_ID,BLPOLY_ID,SOURCE,SACC,FCODE"),
}


def collect(root):
    root.mkdir(exist_ok=True, parents=True)
    stop = root / "STOP"
    def request(url):
        if stop.exists() or shutil.disk_usage(root).free < 5_500_000_000:
            raise RuntimeError("Check host restrictions and free space")
        time.sleep(1.2)
        try:
            with urlopen(url, timeout=90) as f:
                raw = f.read()
        except HTTPError as exc:
            if exc.code in (403, 429):
                stop.touch()
            raise
        data = json.loads(raw)
        if "error" in data:
            if data["error"]["code"] in (403, 429):
                stop.touch()
            raise RuntimeError(data["error"])
        return raw

    for layer, (condition, columns) in LAYERS.items():
        url = ROOT + layer + "/FeatureServer/0"
        def version():
            return json.loads(request(url + "?f=json"))["editingInfo"]["lastEditDate"]
        stamp = version()
        folder = root / (layer + "-" + str(stamp))
        folder.mkdir(exist_ok=True)
        oid = columns.split(",")[0]
        digest = hashlib.sha256()
        offset = last = 0
        while True:
            path = folder / f"{offset:07}.json"
            params = dict(where=condition, outFields=columns, orderByFields=oid,
                          resultOffset=offset, resultRecordCount=2000, outSR=4326,
                          returnGeometry=str(layer=="Buildings").lower(),
                          f="geojson" if layer=="Buildings" else "json")
            raw = path.read_bytes() if path.exists() else request(url + "/query?" + urlencode(params))
            page = json.loads(raw)
            for row in page["features"]:
                current = (row.get("attributes") or row["properties"])[oid]
                if current <= last:
                    raise ValueError("Unexpected pagination order")
                last = current
            if not path.exists():
                tmp = path.with_suffix(".tmp")
                tmp.write_bytes(raw)
                tmp.replace(path)
            digest.update(raw)
            offset += len(page["features"])
            print(layer, offset, flush=True)
            if not page["features"] or len(page["features"]) < 2000 and not page.get("exceededTransferLimit"):
                break
        count = json.loads(request(url+"/query?"+urlencode(dict(where=condition,returnCountOnly="true",f="json"))))["count"]
        if count != offset or version() != stamp:
            raise ValueError("Incomplete or changed source")
        (root / (layer+".json")).write_text(json.dumps(dict(version=stamp, count=count, sha256=digest.hexdigest())))


if __name__ == "__main__" and sys.argv[1] == "fetch":
    collect(Path(sys.argv[2]))


def features(root, layer, manifest):
    entry = manifest[layer]
    digest = hashlib.sha256()
    count = 0
    for page in sorted((root / f"{layer}-{entry['version']}").glob("*.json")):
        raw = page.read_bytes()
        digest.update(raw)
        rows = json.loads(raw)["features"]
        count += len(rows)
        yield from rows
    if digest.hexdigest() != entry["sha256"] or count != entry["count"]:
        raise ValueError("Corrupt snapshot")


def controls(root, manifest):
    from collections import Counter
    import re
    from shapely.geometry import shape

    # Keep only one-to-one joins. Never use coordinates to match an address.
    index = {}
    addresses = Counter()
    for feature in features(root, "BuildingDetails", manifest):
        p = feature["attributes"]
        bid = p["BUILDING_ID"]
        no, street, suffix, city = [str(p[k] or "").strip().upper() for k in
                                    ("CIVIC_NUMBER", "STREET_NAME", "STREET_TYPE", "COMMUNITY_NAME")]
        label = " ".join([no, street, suffix]).strip() + ", " + city + ", NS"
        key = re.sub(r"[^\w]", "", label)
        addresses[key] += 1
        if (not bid or bid in index or not re.fullmatch(r"[1-9]\d*[A-Z]?", no)
                or not street or not city or not p["DWELLING_UNITS"] or p["DWELLING_UNITS"] < 1):
            index[bid] = None
            continue
        index[bid] = (key, dict(id=p["ObjectId"], building=bid, address=label, city=city,
                                region="NS", kind="single" if p["DWELLING_UNITS"] == 1 else "multiple"))
    polygons = {}
    points = Counter()
    for feature in features(root, "Buildings", manifest):
        p = feature["properties"]
        bid = p["BL_ID"]
        if not index.get(bid):
            continue
        key, row = index[bid]
        if addresses[key] != 1 or bid in polygons or not feature["geometry"]:
            polygons[bid] = None
            continue
        geom = shape(feature["geometry"])
        if geom.geom_type != "Polygon" or geom.is_empty or not geom.is_valid:
            polygons[bid] = None
            continue
        point = geom.representative_point()
        if not (-65 < point.x < -61 and 44 < point.y < 46):
            raise ValueError("Unexpected projection")
        xy = (round(point.x, 6), round(point.y, 6))
        points[xy] += 1
        polygons[bid] = (xy, dict(row, lng=point.x, lat=point.y, polygon=p["BLPOLY_ID"],
                                  source="HRM-PH-" + p["SOURCE"]))
    for pair in polygons.values():
        if pair and points[pair[0]] == 1:
            yield pair[1]


def prepare(root):
    from collections import Counter
    manifest = {layer: json.loads((root / (layer + ".json")).read_text()) for layer in LAYERS}
    def rank(value):
        return hashlib.sha256(("hrm-1|" + value).encode()).hexdigest()
    rows = sorted(controls(root, manifest), key=lambda r:rank(r["building"]))
    summary = {"sources": manifest}
    if not rows:
        raise ValueError("Empty join")
    for test in (False, True):
        name = "hrmTest" if test else "hrmDev"
        subset = [row for row in rows if (int(rank(row["city"]), 16) % 5 == 0) == test]
        path = Path(".cache", name + ".jsonl")
        with path.open("w") as f:
            for row in subset:
                print(json.dumps(row, sort_keys=True), file=f)
        summary[name] = dict(n=len(subset), communities=len({r["city"] for r in subset}),
                             kind=Counter(r["kind"] for r in subset),
                             source=Counter(r["source"] for r in subset),
                             sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    print(json.dumps(summary, indent=2))


if __name__ == "__main__" and sys.argv[1] == "prepare":
    prepare(Path(sys.argv[2]))
