"""Probe SDB availability in the three regions without ODA. This is a round trip."""
import os
import sys
from pathlib import Path
import duckdb
from prepare import write,sha

root=Path(sys.argv[1])
db=duckdb.connect(config={"threads":1,"memory_limit":"512MB","extension_directory":os.getenv("EXT_DIR",str(root/"ext"))})
db.execute("load spatial")
records={}
for r in ("NL","YT","NU"):
    for fid,num,street,town,x,y in db.execute("""
    with q as (select fid,l_hnumf a,l_stname_c street,l_placenam town,st_transform(st_geomfromwkb(wkb),
    'EPSG:4617','EPSG:4326',always_xy:=true) g from read_parquet(?)
    where l_hnumf>0 and l_hnuml>0 and l_hnumf<>l_hnuml and lower(l_placenam) not in ('none','unknown')
    and lower(l_stname_c) not in ('none','unknown') order by md5('ca1'||fid) limit 100)
    select fid,a,street,town,st_x(st_startpoint(g)),st_y(st_startpoint(g)) from q""",
    [str(root/"nrn"/(r+".parquet"))]).fetchall():
        records[sha(r+str(fid))]=dict(id=fid,source="NRN",kind="endpoint",address=f"{int(num)} {street}, {town}, {r}",region=r,city=town,lat=y,lng=x)
write(Path(".cache"),"endpoints",records)
