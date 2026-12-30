"""Check geometry and source identity without exporting individual points."""
import json
from pathlib import Path
import sys

import duckdb
from pyproj import Transformer
import shapely

sys.path.insert(0, "scripts")
from data import boundaries

db = duckdb.connect(config={"threads":2,"memory_limit":"2GB"})
cache = Path(".cache")
project = Transformer.from_crs(4326,32632,always_xy=True).transform
towns = {"parma":"034027","palermo":"082053","padova":"028060","reggio":"035033","rimini":"099014",
         "trento":"022205","messina":"083048"}
selected = sys.argv[1:] or list(towns)
areas = {code:g for code,_,_,_,g in boundaries() if code in {towns[t] for t in selected}}
report = {}
for name in selected:
    code = towns[name]
    table = f"'.cache/{name}.parquet'"
    if name=="trento":
        table = f"(from {table} where tipo_num='principale')"
    if name in ("padova","reggio","rimini"):
        table = f"(from '.cache/registers.parquet' where source='{name}')"
    if db.sql(f"select count(*) from {table} where code<>'{code}'").fetchall()[0][0]:
        raise ValueError("Unexpected municipality")
    x,y = db.sql(f"select lon,lat from {table}").fetchnumpy().values()
    distances = shapely.distance(shapely.points(*project(x,y)),areas[code])
    info = dict(points=len(x),outside=int(sum(distances>0)),outside100=int(sum(distances>100)),
                max_m=round(float(max(distances)),2))
    info["distinct_positions"],info["distinct_labels"],info["streets"] = db.sql(f"""
        select count(distinct (lon,lat)),count(distinct (street,num,suffix)),count(distinct street)
        from {table}
    """).fetchall()[0]
    # The reverse grid must contain exactly one row per access, irrespective of aliases.
    ids = db.sql(f"""
        with indexed as (
            select json_extract_string(v,'$[6]') as id from '.cache/entries.parquet'
            where starts_with(k,'r:') and json_extract_string(v,'$[5]')='{name}'
        )
        select count(*) from (
            (from indexed except all select id from {table})
            union all (select id from {table} except all from indexed)
        )
    """).fetchall()[0][0]
    if ids:
        raise ValueError("Reverse access identifiers do not match the source")
    info["reverse_id_differences"] = ids
    report[name] = info
print(json.dumps(report,indent=2))
