"""Test both literal and expanded forms of all indexed P.ZZA observations."""
from pathlib import Path
import json
import duckdb

db = duckdb.connect(config={"memory_limit":"1GB","threads":1})
rows = db.sql("""
    select distinct v from '.cache/entries.parquet'
    where starts_with(k,'a:') and substr(k,9,7)=':p zza '
    order by v
""").fetchall()
panels = {"piazza":[],"piazza_full":[]}
for raw, in rows:
    level,code,city,province,region,source,rid,lon,lat,street,num,cap = json.loads(raw)
    if level!="address" or not street.lower().startswith("p.zza "):
        continue
    for name,road in [("piazza",street),("piazza_full","Piazza "+street[6:])]:
        panels[name].append(dict(address=f"{road} {num}, {city} {province}",kind=source,
                                 input_id=rid,code=code,source=source,lat=lat,lon=lon))
for name,items in panels.items():
    if not items:
        raise ValueError("Missing abbreviated street panel")
    Path(f".cache/{name}.json").write_text(json.dumps(items))
