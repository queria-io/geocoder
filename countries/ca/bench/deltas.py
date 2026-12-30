"""Compare two local runs in identical input order. Print only aggregate counts."""
import json
import sys
from collections import Counter
from pathlib import Path

def read(name):
    with Path(".cache",name+".rows").open() as f:
        yield from map(json.loads,f)

for left,right in zip(sys.argv[1:],sys.argv[2:]):
    metrics=Counter()
    for a,b in zip(read(left),read(right),strict=True):
        if any(a[key]!=b[key] for key in ("kind","region","source")):
            raise ValueError("Mismatched cohorts")
        metrics["total"]+=1
        for key,check in [
            ("answer", lambda x:x["answered"]),
            ("100m", lambda x:x["answered"] and x["error"]<=100),
            ("over1km", lambda x:x["answered"] and x["error"]>1000),
        ]:
            if check(a)!=check(b):
                metrics[key+("+" if check(b) else "-")]+=1
    print(left,right,dict(metrics))
