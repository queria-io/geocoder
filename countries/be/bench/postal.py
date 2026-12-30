"""Audit Walloon groups with no points and potential cross-postcode anchors."""

from pathlib import Path
import os
import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
db.read_parquet(str(Path(os.environ["BE_DATA"]) / "wal.parquet")).create_view("raw")
db.execute("""
create temp table sites as
select municipality_id m, street_id t, postcode z, house_number h,
    avg(latitude) filter(ok) y, avg(longitude) filter(ok) x
from (select *, latitude between 49 and 52 and longitude between 2 and 7 as ok
      from raw where status='current')
group by all;
""")
print(
    db.execute("""
with groups_ as (select m,t,z,count(*) n,count(y) v from sites group by all)
select exists(from groups_ b where b.m=a.m and b.t=a.t and b.v>0) as other_postcode,
       count(*) groups_without_points,sum(n) sites_without_points
from groups_ a where v=0 group by 1 order by 1
""").fetchall()
)
# Count each pair in both directions to model withholding either postal side.
print(
    db.execute("""
with pairs as (
select sqrt(((a.y-b.y)*111195)^2+((a.x-b.x)*70500)^2) d
from sites a join sites b on a.m=b.m and a.t=b.t and a.z<>b.z
and try_cast(a.h as bigint) in (try_cast(b.h as bigint)-2,try_cast(b.h as bigint)+2)
where a.y is not null and b.y is not null)
select count(*), median(d), countif(d>1000), countif(d<=100) from pairs
""").fetchall()
)
