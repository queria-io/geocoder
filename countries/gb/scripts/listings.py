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
    "5e3bee2e72fee842f753f3aeab3f0a8e539397663e6cd8acd86e778903184174",
    "31773201f7ea1251b5351d6c524867a5cf2453306c4d7ed9bc53bd9be6c9f700",
    "28523aaa2249292aefa8ab09a172bf564a318b96ec9fe41e53021e32dae49f9e",
    "7156815699405af16ea52d270a0728a90b6f7cb123140b5cad5ae82b574b99b8",
    "3744a2fbf1fb5ce0a7d5517ceb86c1184c5a8805fd604cae2f684af36b8e4345",
    "0841d4bf153599c5627f9c42ebde9de61794d634f3d9571feb3f588878f40024",
    "e9db075619ae8360cc11a1cc9781b42f509f8ef0ecbe963d47b4f9e01e0577f9",
    "cfc6649c0c12642739eacc233c54d3e2f062f5a260668d1c55763aeeaf49836f",
    "089181ee2852246dad6ed3e2ed99bc6a7489f7bcc24a18cf095609ae28eaf5e2",
    "3ae2b100bb5812ac527f4c563120b98ea7575d8e721bd16632dfe1b9e73726a8",
    "30dbfceb39a5ae4974b52a35e222915213b4fc3d2dda8449aae89f3df809f3ea",
    "c5fb8080190199541191fe8950250825de11dfd80c7c12f04c1e968a5dbf38e2",
    "ed689a615fbd0a27fb6d73666f6b2ffecce95420e7a6f7e4aebdfebbe65d0d13",
    "76c814ff038c28263a9c98d48a0cb30166c42bf06d55fabff53710e39d9aeb5d",
    "d5e04c843eedb84754b40765f9bc096475e6ac8a45c88e686e4fabc918cd1dfe",
    "52cf664bbc0c66a3abb8f881e788fd8dee4245124e19ca4620d7b07459b020ea",
    "986548d7280a945b53785a6754a3e3c9263295ea3761cbc6041ec5dae627944d",
    "cc68bbcd16edd5064e4253cc9abf55f9251db67c9a736808952b0a0d475835d8",
    "1ff5badd73387ca95423bd1a9fbf09e683ffa0b50c7ba676d2b7e11c8e80b281",
    "2c1954882ebad0ec50e11b9589dd9eca8ab6665588fbde472f92459c2bcb1735"
]
for page, sha in enumerate(COPELAND_DIGESTS):
    offset=page*2000
    query=urlencode(dict(where="BLPU_LOGICAL_STATUS_CODE='1' AND LPI_LOGICAL_STATUS_CODE='1' AND BLPU_STATE_CODE=2",
                         outFields="OBJECTID,UPRN,BLPU_CLASS,PAO_FROM,PAO_FROM_SUFF,PAO_TO,PAO_TO_SUFF,PAO_NAME,SAON,SAO_FROM,SAO_FROM_SUFF,SAO_TO,SAO_TO_SUFF,STREET_NAME,STREET_TOWN,EASTING,NORTHING",
                         orderByFields='OBJECTID',resultOffset=offset,resultRecordCount=2000,returnGeometry='false',f='json'))
    FILES[f"llpg{offset}.json"]=(COPELAND_URL+query,sha)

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
          for f in json.loads(acquire(f"llpg{page*2000}.json").read_bytes())["features"]]
    if len(rows)!=38259 or len({r['OBJECTID'] for r in rows})!=len(rows):
        raise ValueError("Incomplete register or overlapping pages")
    ids=Counter(r["UPRN"] for r in rows)
    def name_pair(r):
        return tuple(re.sub("[^A-Z0-9]", "", (r[key] or "").upper())
                     for key in ("PAO_NAME","STREET_TOWN"))
    names=Counter(name_pair(r) for r in rows)
    with (ROOT/"names.json").open("w") as out:
        json.dump(["LLPG/"+str(r["UPRN"]) for r in rows
                   if not r["PAO_FROM"] and not (r["SAON"] or "").strip()
                   and names[name_pair(r)]==1],out)
    for r in rows:
        if not r["UPRN"] or ids[r["UPRN"]]!=1: continue
        if r["PAO_TO_SUFF"] or r["SAO_TO"] or r["SAO_TO_SUFF"]: continue
        number=r["PAO_FROM"]
        unit=(r["SAON"] or "").strip()
        name=(r["PAO_NAME"] or "").strip()
        town=(r["STREET_TOWN"] or "").strip()
        street=(r["STREET_NAME"] or "").strip()
        if not street or not town or (r["SAO_FROM"] and not unit): continue
        if r["PAO_TO"]:
            # One property label, never a set of inferred single numbers.
            if not number or r["PAO_FROM_SUFF"] or number >= r["PAO_TO"]: continue
            primary=f"{number}-{r['PAO_TO']} "+street
        elif number:
            primary=str(number)+(r["PAO_FROM_SUFF"] or "").strip()+" "+street
        elif name and not r["PAO_FROM_SUFF"]:
            primary=name+", "+street
        else: continue
        title=(unit+", " if unit else "")+primary
        if any("," in v for v in (street,town,name if not number else "",unit)): continue
        x,y=r["EASTING"],r["NORTHING"]
        if not (294000<x<324000 and 478000<y<524500): raise ValueError("Copeland extent")
        yield ("England","LLPG/"+str(r["UPRN"]),title,town,
               *transform.transform(x,y,errcheck=True))

if __name__=="__main__":
    ROOT.mkdir(exist_ok=True,parents=True)
    if shutil.disk_usage(ROOT).free < 7*1024**3:
        raise RuntimeError("Reserve disk space for processing")
    with (ROOT/"numbered.jsonl").open("w") as out:
        for country,ref,title,place,lon,lat in project():
            if not ref.startswith("LLPG/") and not re.match(r"^\d+[a-zA-Z]?[, ]",title or ""): continue
            if not ref or not (49<lat<61.5 and -9<lon<3):
                raise ValueError("Invalid designation")
            print(json.dumps(dict(country=country,ref=ref,title=title,place=place or "",
                                  longitude=lon,latitude=lat)),file=out)
