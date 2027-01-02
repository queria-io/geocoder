"""Paired register probes, including a deliberately invalid locality."""
import sys
import duckdb
from waimakariri import save

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.read_parquet(sys.argv[1]).create_view("sites")
rows = db.execute("""
select address_id, full_address_number, full_road_name, suburb_locality, town_city,
 territorial_authority, latitude, longitude from sites
where address_lifecycle='Current' and town_city <> suburb_locality
 and territorial_authority is not null and full_road_name is not null
qualify row_number() over(partition by territorial_authority
 order by md5(address_id::varchar || 'nz-m')) <= 100
order by address_id
""").fetchall()
for name in ["ordered", "swapped", "negative"]:
    sample = []
    for i, num, road, loc, city, ta, lat, lon in rows:
        suffix = {"ordered": f"{loc}, {city}", "swapped": f"{city}, {loc}",
                  "negative": f"{city}, {loc} Invalid"}[name]
        sample.append(dict(id=i, address=f"{num} {road} {suffix}, {ta}", area=ta,
                           kind=name, lat=lat, lon=lon, source="AIMS"))
    save(name, sample)
