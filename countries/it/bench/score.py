"""Score ordered outputs, retaining misses in all-input rates."""
import json,sys,math,collections
def distance(row,r):
    rad=math.radians
    a,b=map(rad,[row['lat'],r['latitude']])
    return 12742000*math.asin(min(1,math.sqrt(math.sin((a-b)/2)**2+math.cos(a)*math.cos(b)*math.sin(rad(row['lon']-r['longitude'])/2)**2)))
def score(rows):
    n=len(rows)
    a=[(r,r['answers'][0]) for r in rows if r['answers']]
    d=sorted(distance(r,v) for r,v in a)
    def pct(x,y=n):return round(100*x/y,4) if y else None
    def pair(k):return [pct(k),pct(k,len(a))]
    correct=sum(r['code']==v['codes']['municipality'] for r,v in a)
    return dict(n=n,answer=pct(len(a)),municipality=pair(correct),wrong=pair(len(a)-correct),
        civic=pair(sum(v['match_level']=='address' for _,v in a)),
        **{l:pair(sum(v['coordinates_level']==l for _,v in a)) for l in ['address','interpolation']},
        **{f'p{p}':round(d[math.ceil(p*len(d)/100)-1],2) if d else None for p in (50,90,95)},
        **{f'le{m}':pair(sum(x<=m for x in d)) for m in (10,25,50,100,250)},
        gt1000=pair(sum(x>1000 for x in d)),
        **{f'top{k}':pair(sum(any(v['codes']['municipality']==r['code'] and distance(r,v)<=100 for v in r['answers'][:k]) for r in rows)) for k in (1,3,5)})
if __name__=='__main__':
    rows=json.load(open(sys.argv[1]))
    groups=collections.defaultdict(list)
    for r in rows:
        for key in ['kind','source']:groups[key+'/'+r[key]].append(r)
    print(json.dumps({'all':score(rows),**{k:score(v) for k,v in groups.items()}},indent=2))
