"""Check municipality-only controls and isolate the cost of changed positions."""
from collections import Counter
import json
from pathlib import Path
import sys

from compare import compare,error
from piemonte import CACHE,PANELS,read,norm


def audit(before,after):
    stats = Counter()
    increases = []
    for old,new in zip(before,after,strict=True):
        if old["answers"]==new["answers"]:
            continue
        x,y = error(old),error(new)
        first = new["answers"][0]
        if first["codes"]["municipality"]!=new["code"] or first["coordinates_level"]!="locality":
            raise ValueError("Expected a locality inside the named municipality")
        if norm(new["address"]).startswith("strada "):
            if first["match_level"]!="municipality" or old["answers"][0] not in new["answers"][1:]:
                raise ValueError("A road proxy lost its fallback")
        stats["changed"] += 1
        stats["new_over_1km"] += x<=1000<y
        stats["lost_within_100m"] += x<=100<y
        if y>x:
            increases.append(y-x)
    return dict(stats,farther=len(increases),max_increase_m=round(max(increases,default=0),2))


if __name__=="__main__":
    results = {}
    for name in PANELS:
        original = read(Path(sys.argv[1])/f"it-{name}.json")
        current = read(CACHE/f"it-{name}.json")
        path = CACHE/f"strict-addok-{name}.json"
        if not path.exists():
            path = CACHE/f"addok-{name}.json"
        control = read(path)
        results[name]=dict(control=compare(control,current),positions=audit(original,current))
    print(json.dumps(results,indent=2))
