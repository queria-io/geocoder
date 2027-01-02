"""Count movements for the same ordered source observations across two runs."""
from score import distance
import json,sys
from collections import Counter
for name in sys.argv[1:]:
    old,new=[json.load(open(f'.cache/{prefix}-{name}.json')) for prefix in ('old','it')]
    def outcome(r):
        if not r['answers']:return (False,False,False)
        v=r['answers'][0]
        return (v['codes']['municipality']==r['code'],v['match_level']=='address',distance(r,v)<=100)
    def key(r):
        return (r['source'],r['kind'],r['code'],r['lat'],r['lon'])
    def index(rows):
        by={}
        for r in rows:by.setdefault(key(r),[]).append(outcome(r))
        return by
    a,b=index(old),index(new)
    for i,k in enumerate(['municipality','civic','within100']):
        counts=Counter(y[i]-x[i] for point in a.keys() & b.keys() for x,y in zip(a[point],b[point]))
        print(name,k,'gain',counts[1],'loss',counts[-1],'same',counts[0],'unpaired',len(old)-sum(counts.values()))
