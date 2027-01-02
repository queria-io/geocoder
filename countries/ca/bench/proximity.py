"""Detect near-coincident control geometry without putting references into the index."""
from pathlib import Path
import json
import sys
import duckdb

# At 60 degrees N a 0.0002-degree cell is over 11 m wide.
# The sampled provinces are south of 61 degrees N. A one-cell halo covers 5 m.
def audit(stage,region,tag,db):
    refs="test" if region=="MB" else region+"-check"
    data=list(map(json.loads,Path(".cache",refs+".jsonl").read_text().splitlines()))
    rows=list(map(json.loads,Path(".cache",tag+".rows").read_text().splitlines()))
    if not all(40<=t["lat"]<=61 and t["region"]==region and t["kind"]==r["kind"]
               for t,r in zip(data,rows,strict=True)):
        raise ValueError("Unexpected geographic extent or input order")
    db.execute("""create or replace temp table controls as
        select ordinality as ord,lat,lng,cast(floor(lat*5000) as int)+i dy,cast(floor(lng*5000) as int)+j dx
        from read_json_auto(?) with ordinality as t,range(-1,2) a(i),range(-1,2) b(j)""",
        [str(Path(".cache",refs+".jsonl"))])
    distances={}
    for name,folder,y,x,condition in [
        ("oda","oda","latitude","longitude","true"),
        ("building","nar","bg_latitude","bg_longitude","true"),
        ("blockface","nar","bf_reppoint_latitude","bf_reppoint_longitude","bg_latitude is null")]:
        points=stage/folder/(region+".parquet")
        pairs=db.execute(f"""with p as (
          select {y} y,{x} x,cast(floor({y}*5000) as int) dy,cast(floor({x}*5000) as int) dx
          from read_parquet(?) where {condition} and {y} is not null and {x} is not null
        )
        select ord,min(12742000*asin(sqrt(sin(radians(y-lat)/2)^2+
           cos(radians(lat))*cos(radians(y))*sin(radians(x-lng)/2)^2))) d
        from p join controls using(dx,dy) group by ord having d<=5""",[str(points)]).fetchall()
        distances[name]=dict(pairs)
    out={"n":len(data)}
    for radius in (.2,1,5):
        masks={name:{i for i,d in pairs.items() if d<=radius} for name,pairs in distances.items()}
        exclude=set.union(*masks.values())
        kept=[r for i,r in enumerate(rows,1) if i not in exclude]
        out[str(radius)]={**{name:len(ids) for name,ids in masks.items()},"flagged":len(exclude),
            "retained":len(kept),"answered":sum(r["answered"] for r in kept),
            "within100":sum(r["answered"] and r["error"]<=100 for r in kept)}
    return out

if __name__=="__main__":
    db=duckdb.connect(config={"threads":2,"memory_limit":"2GB"})
    for region in sys.argv[2:] or ["MB","QC","AB","BC","ON"]:
        print(json.dumps({region:audit(Path(sys.argv[1]),region,
            "localityRepeat" if region=="MB" else region+"-final",db)}),flush=True)
