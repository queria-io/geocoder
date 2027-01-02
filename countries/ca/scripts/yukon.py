"""Stage GeoYukon source layers separately from Statistics Canada."""
from pathlib import Path
import hashlib
import os
import shutil
import sys
import time
import urllib.request

import duckdb

BASE="https://map-data.service.yukon.ca/GeoYukon/People_and_Structures/"
LAYERS={
    "Civic_Address_Point": ("civic.zip","660462cdf080e35b3cbded989fbd25c190a064f0d96fb6b03572f968fe3f8af5"),
    "Building_Footprints": ("building.zip","ea2e397836a842e77244eea57ad583f26a6da8ee5c836f037bc842cb2fa8c786"),
}


def checksum(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def stage(root):
    folder=root/"yukon"
    folder.mkdir(exist_ok=True,parents=True)
    db=duckdb.connect(config={"threads":1,"memory_limit":"512MB","extension_directory":os.getenv("EXT_DIR",str(root/"ext"))})
    db.execute("load spatial")
    for layer,(filename,expected) in LAYERS.items():
        source=root/filename
        output=folder/(layer+".parquet")
        if not source.exists():
            time.sleep(1.2)
            tmp=source.with_suffix(".part")
            with urllib.request.urlopen(BASE+layer+"/"+layer+".shp.zip",timeout=90) as r,tmp.open("wb") as f:
                shutil.copyfileobj(r,f)
            if checksum(tmp)!=expected:
                raise ValueError("Review changed GeoYukon edition")
            tmp.replace(source)
        if checksum(source)!=expected:
            raise ValueError(filename)
        marker=output.with_suffix(".ok")
        key=expected+" "+checksum(Path(__file__))
        if output.exists() and marker.exists() and marker.read_text()==key+" "+checksum(output):
            continue
        src=f"st_read('/vsizip/{source}/{layer}.shp')"
        if layer=="Civic_Address_Point":
            sql=f"""select '{expected}' archive_sha256,NGUID,STATUS,PLACEMENT,DATEUPDATE,
            INC_MUNI,UNINC_COMM,ADDNUM_PRE,ADD_NUMBER,ADDNUM_SUF,ST_PRETYP,ST_NAME,ST_POSTYPE,ST_POSDIR,
            st_y(g) latitude,st_x(g) longitude from
            (select *,st_transform(geom,'EPSG:3578','EPSG:4326',always_xy:=true) g from {src})"""
            check="count(distinct (NGUID,STATUS))=count(*) and count(NGUID)=count(*) and count_if(latitude between 59 and 70 and longitude between -142 and -120)=count(*)"
        else:
            sql=f"""select '{expected}' archive_sha256,OGC_FID,DATE,SOURCE,COMMUNITY,METHOD,
               st_isvalid(geom) valid_geometry,st_aswkb(geom) wkb from {src}"""
            check="count(distinct OGC_FID)=count(*) and count(wkb)=count(*)"
        tmp=output.with_suffix(".part")
        db.execute(f"copy ({sql}) to '{tmp}' (format parquet,compression zstd)")
        count,passed=db.execute(f"select count(*),{check} from read_parquet(?)",[str(tmp)]).fetchone()
        if not count or not passed:
            raise ValueError(layer)
        tmp.replace(output)
        marker.write_text(key+" "+checksum(output))
        print(layer,count)


if __name__=="__main__":
    stage(Path(sys.argv[1]).resolve())
