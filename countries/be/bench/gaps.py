"""Freeze a position-omission diagnostic, separate from the original matching split."""

import argparse
import duckdb, hashlib, json, os
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("--extension", action="store_true")
extension = parser.parse_args().extension
db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
parts = {"extension": []} if extension else {"dev": [], "check": []}
if extension:
    db.execute("""
        create temp table excluded as
        select distinct region, street_id from read_json_auto('.cache/variants-dev.json')
    """)
selection = (
    """
    from (select * from sample where not hold
          qualify row_number() over(order by cluster)>2500) as extra
    anti join excluded using(region,street_id)
    order by md5('be-extension-v1/'||cluster) limit 5000
    """
    if extension
    else "from sample qualify row_number() over(partition by hold order by cluster)<=2500 order by cluster"
)
for region in ["bru", "wal", "vlg"]:
    db.read_parquet(
        str(Path(os.environ["BE_DATA"]) / (region + ".parquet"))
    ).create_view("r", replace=True)
    rows = db.execute(
        """
    with grouped as (
      select region_code as region,municipality_id as municipality,postcode,street_id,house_number as h,
       min(latitude) as latitude,min(longitude) as longitude,
       min(coalesce(streetname_de,streetname_fr,streetname_nl)) as street,
       min(coalesce(municipality_name_de,municipality_name_fr,municipality_name_nl)) as city
      from r where status='current' and latitude between 49 and 52 and longitude between 2 and 7
      and regexp_full_match(house_number,'[1-9][0-9]{0,5}') and street_id is not null and postcode is not null
      group by all having min(latitude)=max(latitude) and min(longitude)=max(longitude)),
    eligible as (
      select *,md5('be-gaps-v1/'||region||municipality||street_id) as cluster
      from grouped where street is not null and city is not null
      qualify count(*) over(partition by municipality,street_id,postcode)>=3),
    sample as (
      select *,left(cluster,1) in ('0','1','2','3') as hold from eligible
      qualify row_number() over(partition by cluster order by md5(h||'/'||postcode))=1)
    select hold,region,municipality,postcode,h,latitude,longitude,street,city
    """
        + selection
    ).fetchall()
    for hold, r, m, z, h, y, x, s, c in rows:
        parts["extension" if extension else "check" if hold else "dev"].append(
            dict(
                region=r,
                municipality=m,
                house=h,
                latitude=y,
                longitude=x,
                address=f"{s} {h}, {z} {c}",
                kind="masked_number",
                source="BeSt",
            )
        )
for name, rows in parts.items():
    data = json.dumps(rows, ensure_ascii=False).encode()
    Path(".cache/gap-" + name + ".json").write_bytes(data)
    print(name, len(rows), hashlib.sha256(data).hexdigest())
