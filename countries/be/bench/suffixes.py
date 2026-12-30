"""Count missing civic suffixes and freeze a separate masked development panel."""

import hashlib
import json
import os
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "3GB"})
out = Path(".cache")
panels = {"dev": [], "check": []}
coverage = {}
for region in ["bru", "vlg", "wal"]:
    db.read_parquet(
        str(Path(os.environ["BE_DATA"]) / (region + ".parquet"))
    ).create_view("raw", replace=True)
    db.execute("""
    create or replace temp table sites as
    with grouped as (
    select region_code region,municipality_id municipality,street_id,postcode,house_number house,
      min(coalesce(streetname_de,streetname_fr,streetname_nl)) street,
      min(coalesce(municipality_name_de,municipality_name_fr,municipality_name_nl)) city,
      min(latitude) filter(valid) latitude, min(longitude) filter(valid) longitude,
      max(latitude) filter(valid) ymax,max(longitude) filter(valid) xmax
    from (select *,latitude between 49 and 52 and longitude between 2 and 7 as valid from raw)
    where status='current'
    group by all)
    select *,regexp_extract(house,'^[1-9][0-9]{0,5}') num,
      regexp_full_match(house,'[1-9][0-9]{0,5} ?[a-zA-Z]') suffix
    from grouped
    """)
    coverage[region] = db.sql("""
    with evidence as (
    select *,bool_or(latitude is not null and house=num) over w base,
      bool_or(latitude is not null and suffix) over w sibling
    from sites where suffix or house=num or latitude is null window w as(partition by municipality,street_id,postcode,num))
    select count(*) missing,count(*) filter(suffix) letter,
      count(*) filter(suffix and base) with_base,
      count(*) filter(suffix and not base and sibling) sibling_only,
      count(*) filter(house=num and sibling) inverse
    from evidence where latitude is null
    """).fetchall()[0]
    rows = db.sql("""
    with eligible as (
    select *, md5('be-letter-v1/'||region||'/'||street_id) cluster
    from sites where suffix and street_id is not null and postcode is not null
      and city is not null and street is not null and latitude=ymax and longitude=xmax
    qualify row_number() over(partition by street_id order by md5(house||'/'||postcode),municipality)=1),
    parts as (select *,left(cluster,1)<'4' as hold from eligible)
    select hold,region,municipality,street_id,postcode,house,latitude,longitude,
      street||' '||house||', '||postcode||' '||city address
    from parts qualify row_number() over(partition by hold order by cluster)<=2000
    order by cluster
    """).fetchall()
    for hold, r, m, t, z, h, y, x, q in rows:
        panels["check" if hold else "dev"].append(
            dict(
                region=r,
                municipality=m,
                street_id=t,
                postcode=z,
                house=h,
                latitude=y,
                longitude=x,
                address=q,
                kind="letter",
                source="BeSt",
            )
        )
    db.execute("drop table sites")
print("missing, letter, with_base, sibling_only, inverse", coverage)
for split, rows in panels.items():
    data = json.dumps(rows, ensure_ascii=False).encode()
    (out / f"letter-{split}.json").write_bytes(data)
    print(split, len(rows), hashlib.sha256(data).hexdigest())
