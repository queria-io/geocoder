"""Create local, deterministic reference files. Do not publish individual rows."""
import collections
import hashlib
import json
from pathlib import Path
import re
import sys

import duckdb
from shapely.geometry import shape


def sha(x):
    return hashlib.sha256(x.encode()).hexdigest()


def write(folder, name, records):
    path = folder / (name + ".jsonl")
    with path.open("w") as f:
        for key in sorted(records):
            print(json.dumps(records[key], sort_keys=True), file=f)
    print(name, len(records), hashlib.sha256(path.read_bytes()).hexdigest())


def housing(root, out):
    splits = {s: {} for s in ("dev", "test")}
    hashes = hashlib.sha256()
    counts = collections.Counter()
    ids = set()
    for file in sorted(root.glob("*.json")):
        data = file.read_bytes()
        hashes.update(data)
        page = json.loads(data)["features"]
        for feature in page:
            p = feature["properties"]
            oid = p["OBJECTID"]
            if oid in ids:
                raise ValueError("Duplicate assessment")
            ids.add(oid)
            town = re.sub(r"\s*\(.*", "", p["Muni_Name_With_Typ"] or "").strip()
            addr = (p["Property_Address"] or "").strip()
            if not town or town in ("WINNIPEG","BRANDON") or not feature["geometry"]:
                continue
            if not re.match(r"^[1-9]\d*[A-Z]?\s+.*[A-Z]", addr) or re.search(r"\b(LOT|BLK|PLAN|SEC|TWP|BLOCK|PARCEL)\b", addr):
                continue
            polygon = shape(feature["geometry"])
            if polygon.is_empty or not polygon.is_valid:
                continue
            point = polygon.representative_point()
            if not (48.9 < point.y < 60.1 and -102 < point.x < -88):
                continue
            split = "test" if int(sha("ca1|" + town)[:8],16) % 5 == 0 else "dev"
            key = sha(town + "|" + re.sub("[^A-Z0-9]", "", addr))
            counts[key] += 1
            splits[split][key] = dict(id=oid,address=f"{addr}, {town}, MB",city=town,region="MB",
                source="OpenMB",kind="multi" if int(p["Dwelling_Units"])>1 else "single",
                lat=point.y,lng=point.x)
    if not ids or page:
        raise ValueError("Missing terminal page")
    print("OpenMB", len(ids), hashes.hexdigest())
    for name, records in splits.items():
        write(out, name, {k:r for k,r in records.items() if counts[k]==1})


def variants(root, out):
    db=duckdb.connect(config={"threads":2,"memory_limit":"2GB"})
    rows={}
    for path in sorted((root/"oda").glob("*.parquet")):
        for oid,no,street,city,region,lat,lng in db.execute("""
          select id, street_no,street,csdname,region,latitude,longitude from read_parquet(?)
          where regexp_full_match(street_no,'[1-9][0-9]*') and street is not null and csdname is not null
          order by md5('ca1'||id) limit 300""",[str(path)]).fetchall():
            for kind,query in [('base',f'{no} {street}, {city}, {region}'),
                               ('unit',f'2-{no} {street.lower()}, {city.lower()}, {region}')]:
                rows[sha(oid+kind)]=dict(id=oid,address=query,region=region,city=city,lat=lat,lng=lng,kind=kind,source="ODA")
    write(out,"variants",rows)


if __name__ == "__main__":
    folder=Path(".cache")
    folder.mkdir(exist_ok=True)
    if sys.argv[1]=="housing":
        housing(Path(sys.argv[2]),folder)
    else:
        variants(Path(sys.argv[2]),folder)
