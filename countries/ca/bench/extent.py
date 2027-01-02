"""Stratify Manitoba scores by the possible displacement of the parcel reference."""
from collections import defaultdict
from pathlib import Path
from math import sin,cos,asin,sqrt,radians,ceil
import hashlib
import json
import sys

from shapely.geometry import shape
from shapely import get_coordinates

def extent(feature, reference):
    poly=shape(feature["geometry"])
    point=poly.representative_point()
    if abs(point.x-reference["lng"])>1e-8 or abs(point.y-reference["lat"])>1e-8:
        raise ValueError("Inconsistent polygon reference")
    y,x=radians(point.y),radians(point.x)
    def distance(lon,lat):
        a,b=radians(lon),radians(lat)
        return 12742000*asin(sqrt(sin((b-y)/2)**2+cos(y)*cos(b)*sin((a-x)/2)**2))
    return max(distance(*v) for v in get_coordinates(poly))

def build(root,refs):
    digest=hashlib.sha256()
    labels={}
    for path in sorted(root.glob("*.json")):
        data=path.read_bytes()
        digest.update(data)
        for f in json.loads(data)["features"]:
            oid=f["properties"]["OBJECTID"]
            if oid in refs:
                if oid in labels:
                    raise ValueError("Duplicate source identifier")
                radius=extent(f,refs[oid])
                labels[oid]=next((str(n) for n in (25,50,100,250,500) if radius<=n),"larger")
    if digest.hexdigest()!="76d77e9f008a1b0d854e0f1096a1dc6c05969e238342efb4150a4344d7076cbc":
        raise ValueError("Unexpected assessment source")
    if labels.keys()!=refs.keys():
        raise ValueError("Missing feature")
    return labels

def summarize(rows):
    errors=sorted(r["error"] for r in rows if r["answered"])
    return dict(n=len(rows),answered=len(errors),within100=sum(e<=100 for e in errors),
                over1000=sum(e>1000 for e in errors),p50=errors[(len(errors)-1)//2] if errors else None,
                p95=errors[ceil(len(errors)*.95)-1] if errors else None,
                city=sum(r["city"] for r in rows),number=sum(r["number"] for r in rows))

def evaluate(root,ref,n,tags):
    def load(file):
        return list(map(json.loads,Path(".cache",file).read_text().splitlines()))
    inputs=load(ref+".jsonl")[:n]
    refs={t["id"]:t for t in inputs}
    if len(refs)!=n:
        raise ValueError("Input size or duplicated ID")
    labels=build(root,refs)
    out={}
    for tag in tags:
        groups=defaultdict(list)
        for t,r in zip(inputs,load(tag+".rows"),strict=True):
            if any(t[k]!=r[k] for k in ("region","kind","source")):
                raise ValueError("Inconsistent rows")
            label=labels[t["id"]]
            for key in ("all","radius/"+label,t["kind"]+"/"+label,
                        "compact" if label in ("25","50","100") else "extended"):
                groups[key].append(r)
        out[tag]={key:summarize(group) for key,group in sorted(groups.items())}
    print(json.dumps(out,indent=2))

if __name__=="__main__":
    evaluate(Path(sys.argv[1]),sys.argv[2],int(sys.argv[3]),sys.argv[4:])
