"""Project the four public designation files without descriptions or staff fields."""
import csv
import hashlib
import json
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlencode
from tempfile import TemporaryDirectory

from pyproj import Transformer

ROOT = Path(".cache/designations")
FILES = {
    "listed.csv": ("https://files.planning.data.gov.uk/dataset/listed-building.csv",
                   "79bad57ddc68f07d637c9ead00809a9e111d6d91115062e37e5d5f337559db60"),
    "hes.zip": ("https://inspire.hes.scot/AtomService/DATA/lb_scotland.zip",
                "87301f27be413f32abbb987352def0b43cecb780f9b153aa2c531d9f2f9b3ca8"),
    "cadw.json": ("https://datamap.gov.wales/geoserver/ows?service=WFS&version=1.0.0&request=GetFeature&typename=inspire-wg%3ACadw_ListedBuildings&outputFormat=json&srs=EPSG%3A27700&srsName=EPSG%3A27700",
                  "ce6f2e62026d672087a87f5a67a654d2019542616a2aac43407804224529f75e")
}

# DfC Historic Buildings Record, OGL mirror. Discard postcode lines.
NI_URL="https://services6.arcgis.com/MmUrOQU5v1he9gfS/arcgis/rest/services/Northern_Ireland_Listed_Buildings/FeatureServer/0/query?"
NI_DIGESTS = [
    "fc235bf54f54a983a2ffa5191e36f357d95acbd26688aaf0cb0c829004e8b7b6",
    "a3a6c67b1e082cfabde1c7777eafc2a605e83bec4fad1095bf361e2414a87b21",
    "7767cb507785387b7ca02ede04ac851a0db2390fd0a9457654eb8991db11278a",
    "b0d1b67e7955d4ceec8aa252cda576dc20cd313d63f6ee62afe15624f222a7c0",
    "cd7f86079d41b168a4ddb412416eb0f3f9f36a6ae518b2a9327fe58be2eb1ab3",
    "8a11150bd6ef7a7ac7d7c19c8fc5e29279b3699a9d8c5ce243195a85c260feb1",
    "521b9498c5f9be8c9f7ec2db72a33dbc2dad5160c5c1b614a9f0ae9dd4d58339",
    "6dfe8cb20762944621a25ab2446dc030111dd5ae04a874f5c520bcab7117753f"
]
for page, sha in enumerate(NI_DIGESTS):
    offset=page*2000
    query=urlencode(dict(where="1=1",outFields="OBJECTID,HB_ref,Address,CurrentGra",
                         outSR=4326,orderByFields="OBJECTID",resultOffset=offset,
                         resultRecordCount=2000,f="json"))
    FILES[f"dfc{offset}.json"]=(NI_URL+query,sha)

def acquire(name):
    path = ROOT/name
    url, sha = FILES[name]
    paused = ROOT/(name+".paused")
    tmp = ROOT/(name+".part")
    if not path.exists():
        if paused.exists():
            raise RuntimeError("Source paused after refusal")
        time.sleep(1.1)
        try:
            with urllib.request.urlopen(url,timeout=180) as src, tmp.open("wb") as dst:
                shutil.copyfileobj(src,dst)
        except (urllib.error.URLError, OSError) as err:
            if any(code in str(err) for code in ("403","429")):
                paused.touch()
            raise
    with (path if path.exists() else tmp).open("rb") as src:
        if hashlib.file_digest(src,"sha256").hexdigest()!=sha:
            raise ValueError("Review changed release, terms and schema for "+name)
    if not path.exists():
        tmp.replace(path)
    return path

def project():
    transform = Transformer.from_crs(27700,4326,always_xy=True,allow_ballpark=False)
    with acquire("listed.csv").open(encoding="utf-8-sig") as src:
        for r in csv.DictReader(src):
            m=re.fullmatch(r"POINT \(([-.\d]+) ([-.\d]+)\)",r["point"])
            if m and r["quality"]=="authoritative" and not r["end-date"]:
                yield "England",r["reference"],r["name"],"",float(m[1]),float(m[2])
    archive=acquire("hes.zip").resolve()
    path=ROOT/"scotland.csv"
    with TemporaryDirectory(dir=ROOT) as dest:
        tmp=Path(dest)/"scotland.csv"
        subprocess.run(["ogr2ogr","-f","CSV",str(tmp),f"/vsizip/{archive}/Listed_Buildings.shp",
                        "-select","ENT_REF,ENT_TITLE,DES_REF,X,Y,ACCURACY,PRECISION"],check=True)
        tmp.replace(path)
    with path.open() as src:
        for r in csv.DictReader(src):
            if r["ACCURACY"]!="Location Digitised on OS MasterMap": continue
            if r["PRECISION"] not in ("Within 1m","Within 2.5m","Within 5m","Within 8m","Within 10m"): continue
            yield ("Scotland",r["DES_REF"]+"/"+r["ENT_REF"],r["ENT_TITLE"],"",
                   *transform.transform(float(r["X"]),float(r["Y"]),errcheck=True))
    data=json.loads(acquire("cadw.json").read_bytes())
    if not data["crs"]["properties"]["name"].endswith("::27700"):
        raise ValueError("Unexpected Cadw CRS")
    for feature in data["features"]:
        r=feature["properties"]
        if len(feature["geometry"]["coordinates"]) != 1: continue
        if r["DesignationStatus_en"]!="Designated" or r["BroadClass"]!="Domestic": continue
        yield ("Wales",str(r["RecordNumber"]),r["Name"],r["Community"],
               *transform.transform(*feature["geometry"]["coordinates"][0][:2],errcheck=True))

    for page in range(len(NI_DIGESTS)):
        batch=json.loads(acquire(f"dfc{page*2000}.json").read_bytes())
        if batch["spatialReference"]["wkid"]!=4326:
            raise ValueError("Unexpected DfC CRS")
        for item in batch["features"]:
            r=item["attributes"]
            if r["CurrentGra"] not in ("A","B+","B","B1","B2"): continue
            lines=[x.strip() for x in (r["Address"] or "").splitlines() if x.strip()]
            if len(lines)<2 or re.search(r"\bBT\s*\d", " ".join(lines[:2]),re.I): continue
            if not r["HB_ref"] or not item.get("geometry"): continue
            yield ("Northern Ireland",f'{r["HB_ref"]}/{r["OBJECTID"]}',lines[0],lines[1],
                   item["geometry"]["x"],item["geometry"]["y"])

if __name__=="__main__":
    ROOT.mkdir(exist_ok=True,parents=True)
    if shutil.disk_usage(ROOT).free < 7*1024**3:
        raise RuntimeError("Reserve disk space for processing")
    with (ROOT/"numbered.jsonl").open("w") as out:
        for country,ref,title,place,lon,lat in project():
            if not re.match(r"^\d+[a-zA-Z]?[, ]",title or ""): continue
            if not ref or not (49<lat<61.5 and -9<lon<3):
                raise ValueError("Invalid designation")
            print(json.dumps(dict(country=country,ref=ref,title=title,place=place or "",
                                  longitude=lon,latitude=lat)),file=out)
