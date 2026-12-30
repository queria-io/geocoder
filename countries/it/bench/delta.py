"""Paired error changes. Report no raw inputs or locations."""
import json,sys
from score import distance
before,after=[json.load(open(p)) for p in sys.argv[1:]]
assert len(before)==len(after)
def error(r):
    return distance(r,r['answers'][0]) if r['answers'] else float('inf')
counts=dict(better=0,worse=0,same=0)
for a,b in zip(before,after):
    assert a['address']==b['address']
    x,y=error(a),error(b)
    counts['better' if y<x else 'worse' if x<y else 'same']+=1
print(json.dumps(counts))
