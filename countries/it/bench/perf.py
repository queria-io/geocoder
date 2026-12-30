"""Report workerd process counters from the local harness."""
import json,math,statistics,sys
for path in sys.argv[1:]:
    runs=json.load(open(path))
    first,batch=runs[0],runs[-1]
    singles=runs[1:] if first.get("reverse") else runs[1:-1]
    ms=sorted(r['ms'] for r in singles)
    def mean(k):
        values=[r[k] for r in singles if r.get(k)!=None]
        return round(statistics.mean(values),2) if values else None
    print(path,dict(cold=first['ms'],second=singles[0]['ms'],n=len(ms),
        percentiles=[ms[math.ceil(len(ms)*p)-1] for p in (.5,.95,.99)],
        reads=mean('reads'),bytes=mean('bytes'),waves=mean('waves'),cpu=mean('workerdCpuMs'),
        batch25=None if first.get('reverse') else batch['workerdCpuMs'],hwm=max(r.get('processHwmKiB',0) for r in runs),
        heap=max(r['heap'] for r in runs),errors=sum(r['status']!=200 for r in runs)))
