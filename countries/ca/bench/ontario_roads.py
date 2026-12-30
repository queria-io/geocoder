"""NRN endpoint round trips with and without the legal municipal prefix."""
from pathlib import Path
import os
import sys

import duckdb
from prepare import write,sha

db=duckdb.connect(config={"threads":2,"memory_limit":"1GB","extension_directory":os.environ.get("EXT_DIR",str(Path(sys.argv[1])/"ext"))})
db.execute("load spatial")
records={}
for fid,num,street,town,x,y in db.execute("""
    with q as (select fid,l_hnumf a,l_stname_c street,l_placenam town,st_transform(st_geomfromwkb(wkb),
    'EPSG:4617','EPSG:4326',always_xy:=true) g from read_parquet(?)
    where l_hnumf>0 and l_hnuml>0 and l_hnumf<>l_hnuml
    and regexp_matches(l_placenam,'^(City|Township|Town|Municipality|Village) of ')
    and lower(l_stname_c) not in ('none','unknown') order by md5('on1'||fid) limit 1000)
    select fid,a,street,town,st_x(st_startpoint(g)),st_y(st_startpoint(g)) from q""",
    [str(Path(sys.argv[1])/"nrn/ON.parquet")]).fetchall():
    short=town.split(" of ",1)[1]
    for kind,city in [("official",town),("short",short)]:
        records[sha(kind+str(fid))]=dict(id=fid,source="NRN",kind=kind,address=f"{int(num)} {street}, {city}, ON",region="ON",city=city,lat=y,lng=x)
write(Path(".cache"),"ontario-roads",records)
