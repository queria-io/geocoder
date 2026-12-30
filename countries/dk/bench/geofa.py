"""Separate GeoFA published projection and external geometry controls. Never read DAR."""

import hashlib
import json
from pathlib import Path

import duckdb
import shapely
from pyproj import Transformer

root = Path(".cache/geofa")
project = Transformer.from_crs(25832, 4326, always_xy=True)
db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
manifest = json.loads((root / "manifest.json").read_text())
with (root / "records.ndjson").open("w") as out:
    for file in manifest:
        raw = (root / (file["name"] + ".json")).read_bytes()
        if hashlib.sha256(raw).hexdigest() != file["sha256"]:
            raise ValueError("Snapshot mismatch")
        if file["name"] == "areas":
            continue
        rows = json.loads(raw)["data"]
        if len(rows) != file["rows"]:
            raise ValueError("Missing rows")
        for row in rows:
            row.update(source_sha256=file["sha256"], retrieved_utc=file["utc"])
            print(json.dumps(row, ensure_ascii=False), file=out)
db.execute("""
copy (select * from read_json('.cache/geofa/records.ndjson',format='newline_delimited',columns={
'id':'VARCHAR','authority':'INTEGER','municipality':'INTEGER','street':'VARCHAR','house':'VARCHAR',
'zip':'INTEGER','bfe':'INTEGER','building':'VARCHAR','usage_code':'VARCHAR','recorded':'VARCHAR',
'footprint':'VARCHAR','source_sha256':'VARCHAR','retrieved_utc':'VARCHAR'}))
to '.cache/geofa/assessments.parquet' (format parquet);
create view raw as select * from '.cache/geofa/assessments.parquet';
""")
total, ids = db.sql("select count(*),count(distinct id) from raw").fetchall()[0]
assert (
    total
    == ids
    == sum(x["n"] for x in json.loads((root / "areas.json").read_text())["data"])
)
print("assessments", total)
db.execute(Path("models/entries.sql").read_text().split(";")[0])
db.execute("""
create table candidates as
with evidence as (
 select *,count(*) over(partition by zip,fold(street),upper(trim(house))) address_count,
 count(*) over(partition by building) building_count,
 count(*) over(partition by md5(footprint)) shape_count,
 case when usage_code ilike 'Fritliggende enfamiliehus%' then 'detached'
 when usage_code ilike 'Etagebolig%' then 'multifamily'
 when usage_code ilike 'Stuehus til landbrug%' then 'farmhouse'
 when usage_code ilike '%Række-%' or usage_code ilike 'Rækkehus%' or usage_code ilike 'Dobbelthus%' then 'terraced' end as pattern
 from raw)
select id, lpad(municipality::varchar,4,'0') as local_government_code,trim(street) as street_label,
upper(trim(house)) as house_number,zip::varchar as postal_code,pattern,footprint,bfe,
if(left(md5('geofa1/'||bfe),1)<'8','dev','test') panel
from evidence where address_count=1 and building_count=1 and shape_count=1 and building is not null
and bfe>0 and municipality=authority and municipality<>751 and pattern is not null
and regexp_full_match(upper(trim(house)),'[1-9][0-9]{0,2}[A-ZÆØÅ]?')
and zip between 1000 and 9999 and length(trim(street))>0
""")
print(
    "eligible before geometry", db.sql("select count(*) from candidates").fetchall()[0]
)
# Never publish the per-address labels.
with (root / "labels.ndjson").open("w") as out:
    cur = db.execute("select * from candidates order by id")
    while batch := cur.fetchmany(4096):
        shapes = shapely.from_wkt([r[6] for r in batch], on_invalid="ignore")
        valid = (
            shapely.is_valid(shapes)
            & (shapely.area(shapes) > 0)
            & (shapely.get_num_geometries(shapes) == 1)
        )
        centers = shapely.centroid(shapes)
        inside = shapely.contains(shapes, centers)
        fallback = shapely.point_on_surface(shapes[valid & ~inside])
        centers[valid & ~inside] = fallback
        lon, lat = project.transform(shapely.get_x(centers), shapely.get_y(centers))
        for i, (uid, code, street, num, zip_code, kind, _, bfe, panel) in enumerate(
            batch
        ):
            if not valid[i] or not (54 < lat[i] < 58 and 7 < lon[i] < 16):
                continue
            print(
                json.dumps(
                    {
                        "id": uid,
                        "local_government_code": code,
                        "street": street,
                        "house_number": num,
                        "postal_code": zip_code,
                        "pattern": kind,
                        "latitude": lat[i],
                        "longitude": lon[i],
                        "address": f"{street} {num}, {zip_code}",
                        "source": "geofa",
                        "region": "unspecified",
                        "panel": panel,
                        "bfe": bfe,
                        "interior_fallback": not bool(inside[i]),
                    }
                ),
                file=out,
            )
db.execute("""
create table labels as select * from read_ndjson_auto('.cache/geofa/labels.ndjson',sample_size=-1);
copy (select * from labels) to '.cache/geofa/labels.parquet' (format parquet);
""")
assert not db.sql(
    "select bfe from labels group by bfe having count(distinct panel)>1"
).fetchall()
print(
    "labels,municipalities,interior fallback",
    db.sql(
        "select count(*),count(distinct local_government_code),sum(interior_fallback) from labels"
    ).fetchall()[0],
)
db.execute("""copy (select local_government_code, panel,pattern,count(*) n from labels group by all order by all)
 to '.cache/geofa/coverage.csv' (header)""")
for split in ["dev", "test"]:
    for subset, where in [
        ("", ""),
        (
            "-paired",
            "qualify row_number() over(partition by local_government_code order by md5('geo-compare1/'||id))<=5",
        ),
    ]:
        path = Path(f".cache/geofa-{split}{subset}.json")
        db.execute(f"""copy (select * exclude(bfe,panel,interior_fallback) from labels where panel='{split}'
        {where} order by id) to '{path}' (format json,array true)""")
        raw = path.read_bytes()
        if subset:
            paired = []
            for r in json.loads(raw):
                paired.extend(
                    [
                        {**r, "pattern": "postal"},
                        {
                            **r,
                            "pattern": "bare",
                            "address": r["street"] + " " + r["house_number"],
                        },
                    ]
                )
            raw = json.dumps(paired, ensure_ascii=False).encode()
            path.write_bytes(raw)
        print(path, len(json.loads(raw)), hashlib.sha256(raw).hexdigest())
