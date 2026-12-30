"""Coverage and administrative agreement, not distance to a proxy point."""
from collections import Counter
import json
from pathlib import Path
import sys

def tally(row):
    if not row["answers"]:
        return "miss"
    first = row["answers"][0]
    if first["codes"]["municipality"] != row["code"]:
        return "wrong"
    return first["match_level"]

def compare(old, new):
    pairs = Counter()
    for a,b in zip(old,new,strict=True):
        if any(a[k]!=b[k] for k in ("lat","lon","code")):
            raise ValueError("Unpaired data")
        pairs[tally(a)+" to "+tally(b)] += 1
    return dict(n=len(old),before=Counter(map(tally,old)),after=Counter(map(tally,new)),transitions=pairs)

if __name__ == "__main__":
    print(json.dumps(compare(*[json.loads(Path(p).read_bytes()) for p in sys.argv[1:]]),indent=2))
