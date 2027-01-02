"""County of Los Angeles eGIS address export. Keep the original feature ID."""

import sys, json
from pyproj import Transformer
import duckdb
from storage import connect, save
from download import root, get

item = "ed1937ab15214b5d937ef4fe4cb55f44"
url = f"https://hub.arcgis.com/api/download/v1/items/{item}/csv?redirect=false&layers=0"
layer = "https://services.arcgis.com/RmCCgQtiZLDCtblq/arcgis/rest/services/eGIS_Addressing_ADDRESS_POINTSv2/FeatureServer/0?f=json"


def build():
    meta = json.loads(get("la-layer.json", layer).read_text())
    if meta["extent"]["spatialReference"]["latestWkid"] != 2229:
        raise ValueError("Unexpected CRS")
    result = json.loads(get("la-export.json", url).read_text())
    if result.get("status") != "Completed":
        raise ValueError("Export not ready")
    path = get("los_angeles.csv", result["resultUrl"])
    info = root / "los_angeles.csv.json"
    info.write_text(
        json.dumps(
            dict(
                json.loads(info.read_text()),
                url=url,
                version=meta["editingInfo"]["lastEditDate"],
            )
        )
    )
    db = duckdb.connect(config={"memory_limit": "3GB", "threads": 2})
    db.execute("""create table raw as select row_number() over() seq,'LA:'||OBJECTID as id,
      trim(concat_ws(' ',NumPrefix,"Number",NumSuffix)) house,FullName street,
      ZipCode zip,LegalComm city,PostComm1 postal,x::double x,y::double y
      from read_csv('.cache/los_angeles.csv',all_varchar=true,header=true,quote='"',escape='"',store_rejects=true)
      where "Number" is not null and FullName is not null""")
    print(
        "Rejected lines",
        db.execute("select count(distinct line) from reject_errors").fetchone(),
        flush=True,
    )
    xy = db.execute("select seq,x,y from raw").fetchnumpy()
    lng, lat = Transformer.from_crs(2229, 4326, always_xy=True).transform(
        xy["x"], xy["y"]
    )
    seq = xy["seq"]
    db.register("coords", dict(seq=seq, lng=lng, lat=lat))
    db.execute("""copy (select id,house,street,'Los Angeles' as county,city,postal,null::varchar as urb,
     zip,lng,lat,'Address point' placement,'County of Los Angeles eGIS' provider,null::varchar lifecycle
     from raw join coords using(seq) where lat between 32 and 36 and lng between -120 and -116)
     to '.cache/la.parquet' (format parquet,compression zstd)""")
    print(db.execute("select count(*) from '.cache/la.parquet'").fetchone())
    client = connect()
    if client:
        try:
            for p in [root / "la.parquet", info]:
                save(
                    client,
                    p,
                    "county/06037/"
                    + str(meta["editingInfo"]["lastEditDate"])
                    + "/"
                    + p.name,
                )
        except Exception as e:
            sys.exit(type(e).__name__)
        path.unlink()


if __name__ == "__main__":
    build()
