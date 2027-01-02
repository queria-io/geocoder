"""Private general mapping control. See bench/README.md for use limits."""
import hashlib
from collections import Counter
import re
from shapely.geometry import shape
import json
from pathlib import Path
import sys
import time
from urllib.parse import urlencode
from urllib.request import urlopen

URL = ("https://utility.arcgis.com/usrsvcs/servers/4c2e77dc07614be39db165eeedcad584/"
       "rest/services/Buildings/FeatureServer/1/query?")
FILTER = "FEATURETYPE=1 AND BUILDINGCLASS IN (14,19) AND CAPTUREMETHOD='Imagery Digitized' AND ADDRESS IS NOT NULL"

def fetch(root):
    root.mkdir(parents=True,exist_ok=True)
    last=0
    digest=hashlib.sha256()
    features=[]
    while True:
        page=root/f"{last}.geojson"
        if not page.exists():
            time.sleep(1.2)
            params=dict(where=FILTER+f" AND OBJECTID>{last}",outFields="OBJECTID,BUILDING_ID,ADDRESS,BUILDINGCLASS,FEATURETYPE,CAPTUREMETHOD",
                        orderByFields="OBJECTID",outSR=4326,returnGeometry="true",resultRecordCount=500,f="geojson")
            with urlopen(URL+urlencode(params),timeout=120) as response:
                data=response.read()
            if "features" not in json.loads(data):
                raise ValueError("Invalid source response")
            page.write_bytes(data)
        raw=page.read_bytes()
        digest.update(raw)
        rows=json.loads(raw)["features"]
        if not rows:
            break
        for row in rows:
            p=row["properties"]
            if p["OBJECTID"]<=last or p["FEATURETYPE"]!=1 or p["BUILDINGCLASS"] not in (14,19) or p["CAPTUREMETHOD"]!="Imagery Digitized":
                raise ValueError("Unexpected feature")
            last=p["OBJECTID"]
        features.extend(rows)
    return features,digest.hexdigest()

def controls(features):
    rows=[]
    for feature in features:
        p=feature["properties"]
        address=" ".join(p["ADDRESS"].upper().split())
        if not re.fullmatch(r"[1-9]\d*[A-Z]? [^,]+",address):
            continue
        poly=shape(feature["geometry"])
        if poly.geom_type not in ("Polygon","MultiPolygon") or poly.is_empty or not poly.is_valid:
            continue
        key=re.sub("[^A-Z0-9]","",address)
        rows.append((key,dict(id=p["OBJECTID"],building=p["BUILDING_ID"],
                             kind="medium" if p["BUILDINGCLASS"]==19 else "high",
                             address=address+", Kingston, ON")))
    counts=Counter(key for key,_ in rows)
    ids=Counter(row["building"] for _,row in rows)
    for key,row in rows:
        if counts[key]==1 and row["building"] is not None and ids[row["building"]]==1:
            yield row

if __name__=="__main__":
    features,digest=fetch(Path(sys.argv[1]))
    if digest!="220cd465956f563bf30b4b35819d7ffc7a7789755e779d2ef391970752417f84":
        raise ValueError("Review the updated building edition")
    rows=list(controls(features))
    out=Path(".cache/kingston.jsonl")
    with out.open("w") as f:
        for row in rows:
            print(json.dumps(row,sort_keys=True),file=f)
    print(len(features),len(rows),Counter(r["kind"] for r in rows),hashlib.sha256(out.read_bytes()).hexdigest())
