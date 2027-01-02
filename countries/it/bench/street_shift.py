"""Measure fallback changes without publishing addresses or IDs."""
from collections import Counter
import json
import sys

import duckdb
from score import distance

old,new = sys.argv[1:]
db = duckdb.connect(config={"threads":1, "memory_limit":"512MB"})
db.execute("""
    create temp table changes as
    select k,a.v as before_value,b.v as after_value
    from (select * from read_parquet(?) where starts_with(k,'s:')) a
    join (select * from read_parquet(?) where starts_with(k,'s:')) b using(k)
    where a.v<>b.v
""", [old,new])
counts = Counter()
shifts = []
for a,b,n in db.execute("""
    with addresses as (
        select 's:'||regexp_replace(substr(k,3),' [^ ]*$','') as k
        from read_parquet(?) where starts_with(k,'a:')
    )
    select before_value,after_value,count(*) from addresses join changes using(k)
    group by k,before_value,after_value
""",[new]).fetchall():
    p,q = json.loads(a),json.loads(b)
    counts[n]+=1
    shifts.append(distance(dict(lon=p[7],lat=p[8]),dict(longitude=q[7],latitude=q[8])))
assert len(shifts) == db.execute("select count(*) from changes").fetchone()[0]
print(json.dumps(dict(changed=len(shifts), by_count=counts,
                      maximum_m=round(max(shifts,default=0),2),
                      over_100m=sum(d>100 for d in shifts),
                      over_1km=sum(d>1000 for d in shifts)),indent=2))
