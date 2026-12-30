"""Report paired aggregate differences on the same ordered assessment rows."""
import json
import math
from pathlib import Path
from random import Random
import sys
from collections import defaultdict, Counter

def read(name):
    with (Path(".cache")/name).open() as f:
        yield from map(json.loads,f)

def summarize(reference, a, b):
    def flags(row):
        return [int(row[k]) for k in ("answered","city","number","requestedNumber")] + [
            int(row["answered"] and row["error"]<=100),
            int(row["answered"] and row["error"]>1000)]
    names = ["answered","city","number","requestedNumber","within100","over1000"]
    counts=defaultdict(Counter)
    common=[[],[]]
    groups=defaultdict(lambda: [0]*(1+len(names)))
    for t,x,y in zip(reference,a,b,strict=True):
        if any(x[k]!=t[k] or y[k]!=t[k] for k in ("source","region","kind")):
            raise ValueError("Unexpected cohort order")
        group=groups[t["city"]]
        group[0]+=1
        for i,(left,right) in enumerate(zip(flags(x),flags(y))):
            counts[names[i]][str(left)+str(right)]+=1
            group[i+1]+=left-right
        if x["answered"] and y["answered"]:
            common[0].append(x["error"])
            common[1].append(y["error"])
    def median(values):
        return sorted(values)[(len(values)-1)//2] if values else None
    result=dict(n=sum(v[0] for v in groups.values()),groups=len(groups),
                paired=counts,common_answers=len(common[0]),
                common_p50=list(map(median,common)),
                common_within100=[sum(v<=100 for v in values) for values in common])
    if len(groups)>1:
        rng=Random(122)
        draws=[]
        for _ in range(2000):
            n,*deltas=map(sum,zip(*rng.choices(list(groups.values()),k=len(groups))))
            draws.append([100*d/n for d in deltas])
        result["cluster_percentiles_pp"]={
            k:[round(sorted(v)[i],3) for i in (49,1949)] for k,v in zip(names,zip(*draws))}
    return result

if __name__=="__main__":
    ref,a,b=sys.argv[1:]
    print(json.dumps(summarize(read(ref+".jsonl"),read(a+".rows"),read(b+".rows")),indent=2))
