"""Stage OpenMB survey centres and municipalities, then project grid references."""
from pathlib import Path
import hashlib
import os
import sys
import shutil
import time
import urllib.request
import duckdb

URL="https://geoportal.gov.mb.ca/api/download/v1/items/"
LAYERS={
    "dls.csv": ("11fa11f9015b45438d6493dcb3d8071c/csv?layers=0","8b004d44aa31d16846e1c6ae20765eaffa75bf910b74852196ecc596271c598f"),
    "mun.geojson": ("8b64285c3bf6445a8d0d8ea4a1c43849/geojson?layers=0","456a086c49b824cd30f96388c9b0c0e4de1df9640bda7c057b1266303a67d5f7"),
}

def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()

def stage(root):
    folder=root/"openmb"
    folder.mkdir(exist_ok=True, parents=True)
    db=duckdb.connect(config={"threads":2,"memory_limit":"3GB","extension_directory":os.getenv("EXT_DIR",str(root/"ext"))})
    db.execute("load spatial;set geometry_always_xy=true")
    for name,(suffix,digest) in LAYERS.items():
        source=folder/name
        if not source.exists():
            time.sleep(1.2)
            tmp=source.with_suffix(".partial")
            with urllib.request.urlopen(URL+suffix,timeout=180) as r, tmp.open("wb") as f:
                shutil.copyfileobj(r,f,1<<20)
            if sha(tmp)!=digest:
                raise ValueError("Check the new OpenMB edition before updating")
            tmp.replace(source)
        if sha(source)!=digest:
            raise ValueError(name)
        out=source.with_suffix(".parquet")
        receipt=source.with_suffix(".ok")
        key=digest+" "+sha(Path(__file__))
        if out.exists() and receipt.exists() and receipt.read_text()==key+" "+sha(out):
            continue
        if name=="dls.csv":
            query=f"""select '{digest}' archive_sha256,FID as fid,Quarter as quarter_code,
              SECTION::int as section_no,TOWNSHIP::int as township,RANGE::int as range_no,
              MERIDIAN as meridian,x as easting,y as northing
              from read_csv('{source}') where "Type"='Quarter' and MERIDIAN in ('W1','E1')"""
        else:
            query=f"""select '{digest}' archive_sha256,OBJECTID as fid,MUNI_NO as muni_no,
                MUNI_LIST_NAME as locality,MUNI_TYPE as muni_type,st_aswkb(geom) as wkb
                from st_read('{source}')"""
        tmp=out.with_suffix(".part")
        db.execute(f"copy ({query}) to '{tmp}' (format parquet,compression zstd)")
        n, ids=db.execute("select count(*),count(distinct fid) from read_parquet(?)",[str(tmp)]).fetchall()[0]
        if n!=ids or not n:
            raise ValueError("Missing or duplicate source identifier")
        tmp.replace(out)
        receipt.write_text(key+" "+sha(out))
        print(name,n,flush=True)
    return db

if __name__=="__main__":
    root=Path(sys.argv[1]).resolve()
    db=stage(root)
    if "--project" in sys.argv:
        for name in ["mun","dls"]:
            db.read_parquet(str(root/f"openmb/{name}.parquet")).create_view(name)
        db.execute(Path("models/survey.sql").read_text())
