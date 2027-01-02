"""District and town suffix probes on registered addresses, never independent."""

import sys
import duckdb
from waimakariri import save

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.read_parquet(sys.argv[1]).create_view("register")
rows = db.execute("""with base as (
select address_id id, full_address_number num,full_road_name road,
town_city town,territorial_authority area,latitude lat,longitude lon,
case when town_city is not null and town_city is distinct from suburb_locality then 'town'
when ends_with(territorial_authority,' District') then 'district' end kind
from register where address_lifecycle='Current' and territorial_authority is not null
and full_road_name is not null and full_address_number is not null)
select * from base where kind is not null
qualify row_number() over(partition by area,kind order by md5(id::varchar || 'nz-j-ta'))<=30
order by id""").fetchall()
save(
    "authority",
    [
        dict(
            id=i,
            address=f"{n} {road}, {town if kind == 'town' else area.removesuffix(' District')}, {area}",
            lat=lat,
            lon=lon,
            area=area,
            kind=kind,
            source="AIMS",
        )
        for i, n, road, town, area, lat, lon, kind in rows
    ],
)
