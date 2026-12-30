"""Generate paired locality probes. No external accuracy inference."""
import argparse
import duckdb
from waimakariri import save

parser = argparse.ArgumentParser()
parser.add_argument("points")
parser.add_argument("localities")
parser.add_argument("--check", action="store_true")
args = parser.parse_args()
db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.read_parquet(args.points).create_view("points")
db.read_parquet(args.localities).create_view("localities")
rows = db.execute("""
create macro clean(s) as regexp_replace(lower(strip_accents(s)), '[^a-z0-9]', '', 'g');
with districts as (
 select id, name, additional_name, contains(territorial_authority, ',') multi,
        trim(unnest(string_split(territorial_authority, ','))) area
 from localities
), labels as (
 select distinct id, name, area, multi, trim(unnest(string_split(additional_name, ','))) label
 from districts
), numbered as (
 select *, count(*) over(partition by area, clean(label)) copies
 from labels where clean(label) not in ('',clean(name))
), sampled as (
 select address_id, full_address_number num, full_road_name road, suburb_locality suburb,
        town_city town, territorial_authority area, latitude lat, longitude lon
 from points where address_lifecycle='Current'
 and (left(md5(territorial_authority || 'nz-n'),1) in ('0','1','2','3')) = ?
 qualify row_number() over(partition by territorial_authority, suburb_locality
   order by md5(address_id::varchar || 'nz-n')) <= 3
)
select address_id, num, road, suburb, area, lat, lon, label,
 case when multi then 'boundary' when copies>1 then 'shared' else 'single' end kind
from sampled join numbered using(area) where suburb=name
and clean(label)<>clean(coalesce(town,''))
qualify row_number() over(partition by address_id order by multi desc, copies desc, label, id)=1
order by address_id
""", [args.check]).fetchall()
prefix = "check" if args.check else "dev"
for mode in ["label", "canonical", "wrong"]:
    out = []
    for i, num, road, suburb, area, lat, lon, label, kind in rows:
        place = {"label": label, "canonical": suburb, "wrong": label + " Invalid"}[mode]
        out.append(dict(id=i, address=f"{num} {road}, {place}, {area}", area=area,
                        kind=kind, lat=lat, lon=lon, source="AIMS"))
    save(prefix + "-" + mode, out)
