"""Sample disjoint municipalities or spatial cells. No index or predictions needed."""
from pathlib import Path
import hashlib
import json
import duckdb

cache=Path(".cache")
db=duckdb.connect(config={"threads":2, "memory_limit":"2GB"})
for region in ["QC","AB","BC","ON"]:
    path=cache/(region+"-controls.parquet")
    source={"QC":"MAMH","AB":"Calgary","BC":"Vancouver","ON":"Niagara Falls"}[region]
    group="city" if region=="QC" else "concat(floor(lat*50),'|',floor(lng*50))"
    for kind, n in [("dev",3000),("check",10000)]:
        where="=0" if kind=="check" else "<>0"
        sample=db.execute(f"""select id,num,street,city,lat,lng,kind from read_parquet(?)
            where md5_number_lower('parcel-v1|'||{group})%5{where}
            order by md5('parcel-v1|'||id),id limit {n}""",[str(path)]).fetchall()
        name=region+"-"+kind
        out=cache/(name+".jsonl")
        with out.open("w") as f:
            for oid,num,street,city,y,x,pattern in sample:
                print(json.dumps(dict(id=oid,address=f"{num} {street}, {city}, {region}",city=city,
                   lat=y,lng=x,region=region,kind=pattern,source=source),sort_keys=True),file=f)
        print(name,len(sample),hashlib.sha256(out.read_bytes()).hexdigest(),flush=True)
