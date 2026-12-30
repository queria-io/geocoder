"""A coincident coordinate flags possible reuse. A non-match does not prove independence."""
from pathlib import Path
import sys
import duckdb

stage=Path(sys.argv[1])
db=duckdb.connect(config={"threads":2,"memory_limit":"2GB"})
for region in sys.argv[2:] or ("AB","BC","QC","MB","ON"):
    if region=="MB":
        ref="read_json_auto('.cache/dev.jsonl')"
    else:
        ref=f"read_parquet('.cache/{region}-controls.parquet')"
    # WGS84 and NAD83 are compared only approximately at the precision of ODA.
    db.execute(f"""create or replace temp table ref as
       select distinct round(lat,5) y,round(lng,5) x from {ref}""")
    db.execute(f"""create or replace temp table matches as
      select 'ODA' src, round(latitude,5) y,round(longitude,5) x from '{stage}/oda/{region}.parquet'
      union all
      select 'NAR',round(bg_latitude,5),round(bg_longitude,5) from '{stage}/nar/{region}.parquet'
      where bg_latitude is not null""")
    print(region, db.sql("select count(*) from ref").fetchall(),
          db.sql("""select src,count(distinct (y,x)) from matches join ref using(y,x)
            group by src order by src""").fetchall(),flush=True)
