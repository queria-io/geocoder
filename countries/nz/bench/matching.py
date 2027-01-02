"""Deterministic register probes for matching, never independent truth."""

import sys, json, hashlib, duckdb, re
from pathlib import Path

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
rows = db.execute(
    """
with base as (
select address_id id, full_address_number num, full_road_name road, suburb_locality suburb, town_city city,
latitude lat, longitude lon, territorial_authority area,
case when unit is not null then 'unit' when address_number_high is not null then 'range'
when address_number_suffix is not null then 'suffix' when town_city is null then 'no_town' else 'plain' end kind
from read_parquet(?) where address_lifecycle='Current' and full_address_number is not null and full_road_name is not null)
select * from base qualify row_number() over(partition by area,kind order by md5(id::varchar||'nz20261230'))<=5 order by id
""",
    [sys.argv[1]],
).fetchall()
tests = []
for id, num, road, suburb, city, lat, lon, area, kind in rows:
    tests.append(
        dict(
            id=id,
            address=", ".join(x for x in [num + " " + road, suburb, city] if x),
            lat=lat,
            lon=lon,
            area=area,
            kind=kind,
            source="AIMS",
        )
    )
for mode in ("matching", "practical"):
    if mode == "practical":
        for r in tests:
            s = r["address"].lower().replace(",", "")
            for long, short in [
                ("road", "rd"),
                ("street", "st"),
                ("avenue", "ave"),
                ("drive", "dr"),
            ]:
                s = re.sub(r"\b" + long + r"\b", short, s)
            r["address"] = s + " NZ"
    data = json.dumps(tests).encode()
    Path(mode + ".json").write_bytes(data)
    print(mode, len(tests), hashlib.sha256(data).hexdigest())
