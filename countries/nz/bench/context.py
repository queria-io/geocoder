"""Deterministic register probes. Evaluate ID recall separately from distance."""
import sys
import duckdb
from waimakariri import save

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
for name, path in zip(["addresses", "roads", "localities"], sys.argv[1:], strict=True):
    db.read_parquet(path).create_view(name)
rows = db.execute("""
with base as (
 select address_id id, full_address_number num, full_road_name road, suburb_locality suburb,
 town_city town, territorial_authority area, latitude lat, longitude lon, road_id
 from addresses where address_lifecycle='Current' and territorial_authority is not null
), probes as (
 select b.*, road_name_body label, 'body' kind from base b join roads using(road_id)
 where road_name_type is not null and road_name_body is not null
 union all
 select b.*, trim(split_part(additional_name, ',', 1)), 'additional'
 from base b join localities l on suburb=l.name and area=l.territorial_authority
 where additional_name is not null
 union all
 select b.*, major_name, 'major'
 from base b join localities l on suburb=l.name and area=l.territorial_authority
 where major_name is not null and major_name is distinct from town
)
select id, num, road, label, area, lat, lon, kind from probes
where label<>'' and label is distinct from suburb and label is distinct from town
qualify row_number() over(partition by area,kind order by md5(id::varchar || 'nz-k'),label)<=40
order by kind,id,label
""").fetchall()
save("context", [
    dict(id=i, address=f"{n} {label if kind=='body' else road+', '+label}, {area}",
         kind=kind, area=area, lat=lat, lon=lon, source="AIMS")
    for i,n,road,label,area,lat,lon,kind in rows
])
