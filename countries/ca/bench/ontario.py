"""Niagara Falls assessment polygons, held outside the search build."""
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen
import hashlib
import json
import time
import sys
import os
import shutil

base="https://services9.arcgis.com/oMFQlUUrLd1Uh1bd/arcgis/rest/services/Niagara_Falls_Property_Parcels_WGS_1984/FeatureServer/0/query?"
folder=Path(sys.argv[1])/"niagara"
folder.mkdir(parents=True,exist_ok=True)
digest=hashlib.sha256()
last=0
pages=[]
while True:
    page=folder/f"{last}.geojson"
    if not page.exists():
        if shutil.disk_usage(folder).free < 6_000_000_000:
            raise RuntimeError("Disk reserve")
        time.sleep(1.2)
        params=dict(where=f"OBJECTID>{last}",orderByFields="OBJECTID",outFields="OBJECTID,pID,Street_No,STREET_NAME",
                    returnGeometry="true",resultRecordCount=2000,f="geojson")
        with urlopen(base+urlencode(params),timeout=120) as response:
            raw=response.read()
        features=json.loads(raw)["features"]
        page.write_bytes(raw)
    raw=page.read_bytes()
    digest.update(raw)
    features=json.loads(raw)["features"]
    if not features:
        break
    pages.append(str(page))
    for row in features:
        oid=row["properties"]["OBJECTID"]
        if oid<=last:
            raise ValueError("Unexpected parcel order")
        last=oid
    print(len(pages),len(features),flush=True)
print(digest.hexdigest(),flush=True)

if digest.hexdigest()!="690364a66c5bd695ff6cc155b05f6c97bc4e3e883355e23ce1192c78bf812820":
    raise ValueError("Review the new parcel release")
from parcels import db, export

db.execute("create temp table source(id varchar,num varchar,street varchar,shape geometry)")
for page in pages:
    db.execute("""insert into source
        select pID,Street_No,STREET_NAME,geom from st_read(?)""",[page])
export("ON","""with parcels as (
     select *,st_pointonsurface(shape) pt from source where st_isvalid(shape)
   ) select id,num,street,'Niagara Falls' as city,st_y(pt) lat,st_x(pt) lng,
     'mixed_parcel' as kind from parcels""")
