"""Project public building and gazetteer records without descriptions or staff fields."""
import csv
import hashlib
import json
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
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

COPELAND_URL = "https://services8.arcgis.com/FOeNsIAoVWzxh1TN/arcgis/rest/services/LLPG_Addresses/FeatureServer/0/query?"
COPELAND_DIGESTS = [
    "7dc02a09a652301cb62fda922776c41d52625d99e49e9061a730e8a08a6002a2",
    "4a5a0867aa8cf9d4e9ea1ed08584b9fe16645e2b6468dd83f50d7d5374ff934f",
    "79c9b67f9a3dae541d250e61ca59b8a6a5e2db5319104df970f7f4a2678343e8",
    "96806dc829a70d2e7410008df56d5cb23dada6d5af40c5f43892228544822abd",
    "0aa6c96af5450a2ed6c88187cf12a472872c52fdb9cc4309b3cf0cbe2ce4dad8",
    "53a280e959813defdb33c3ef208405e36d45538460ee234634bc3d12e68311af",
    "48a44d4bde0e04db554f0a8094e71d039c5a6d000e5b6376a5f3305123dd14b5",
    "d6f2bbceab3d9cf7c8757337781123399368bb755d84cca360170b700e6911a7",
    "947b0322823e7b9513871692b931002d9fb51a269e8675dfddb848d7ab9181b5",
    "50d5c757b0eef83758faf4ed38007ba8f6cfe0adb6c2884f5c58dfeddc36c706",
    "f907c294a4d456fb2204554c7191c5542c0f3238cadd2c806a6ec0b318224a91",
    "6710ef036dba8d44f7a67c2affa40eda4bd20369bd0e88d31dab1c12d8bd78ef",
    "628de471d5138bcdb38696b05972ad23f7cf8607d347aee145ec4747fbef3b3e",
    "8480bd07cbfe44e5829a72b21d4b523e7153e49ed1ce763ef2d0898c5d622151",
    "3ac1d9baaaa6faa2dba2e759e85a5d1b8d0f924cbc78ef6663108e084aace555"
]
for page, sha in enumerate(COPELAND_DIGESTS):
    offset=page*2000
    query=urlencode(dict(where="BLPU_LOGICAL_STATUS_CODE='1' AND LPI_LOGICAL_STATUS_CODE='1' AND BLPU_STATE_CODE=2 AND PAO_FROM IS NOT NULL",
                         outFields="OBJECTID,UPRN,BLPU_CLASS,PAO_FROM,PAO_FROM_SUFF,PAO_TO,PAO_TO_SUFF,SAON,STREET_NAME,STREET_TOWN,EASTING,NORTHING",
                         orderByFields='OBJECTID',resultOffset=offset,resultRecordCount=2000,returnGeometry='false',f='json'))
    FILES[f"cp{offset}.json"]=(COPELAND_URL+query,sha)

def acquire(name):
    path = ROOT/name
    url, sha = FILES[name]
    paused = ROOT/(urllib.parse.urlsplit(url).hostname + '.paused')
    tmp = ROOT/(name+".part")
    if not path.exists():
        if paused.exists() or (ROOT/(name+'.paused')).exists():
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

    yield from properties(transform)

def properties(transform):
    # Council-generated address components only. Omit all repeated UPRNs.
    from collections import Counter
    rows=[f["attributes"] for page in range(len(COPELAND_DIGESTS))
          for f in json.loads(acquire(f"cp{page*2000}.json").read_bytes())["features"]]
    ids=Counter(r["UPRN"] for r in rows)
    for r in rows:
        if not r["UPRN"] or ids[r["UPRN"]]!=1: continue
        if r["BLPU_CLASS"] not in ("RD","RD02","RD03","RD04"): continue
        if r["PAO_TO"] or r["PAO_TO_SUFF"] or (r["SAON"] or "").strip(): continue
        number=str(r["PAO_FROM"])+(r["PAO_FROM_SUFF"] or "").strip()
        town=(r["STREET_TOWN"] or "").strip()
        if not town or not r["STREET_NAME"]: continue
        x,y=r["EASTING"],r["NORTHING"]
        if not (294000<x<324000 and 478000<y<524500): raise ValueError("Copeland extent")
        yield ("England","LLPG/"+str(r["UPRN"]),number+" "+r["STREET_NAME"].strip(),town,
               *transform.transform(x,y,errcheck=True))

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
