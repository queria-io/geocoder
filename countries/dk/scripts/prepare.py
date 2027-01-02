"""Build the shared DAR table and a separate historical boundary overlay."""

import hashlib
import json
import shutil
import subprocess
from pathlib import Path
from zipfile import ZipFile

import duckdb
import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import shape

cache = Path(".cache")
cache.mkdir(exist_ok=True)
sources = {
    "dk": (
        "https://data.openaddresses.io/cache/uploads/jeffdefacto/2026-03-27-yr8up/dk_addresses.csv.zip",
        "d9bdaaa12c95ac5542b0197377b9d9aea1325cd7c234be22bcad475fab68f1d5",
    ),
    "kom": (
        "https://raw.githubusercontent.com/justinelliotmeyers/DANMARK_DAGI_2022/6c9355f8d8b2dbe632f94ccac0aef1431e3c01b7/Kommuneinddeling.zip",
        "96d1568833fbd7299aeaade047581e3e5aec67dcda2f62555a94b4b6b47b5770",
    ),
}


def archive(key):
    url, digest = sources[key]
    target = cache / (key + ".zip")
    path = target if target.exists() else target.with_suffix(".part")
    if not target.exists():
        subprocess.run(["curl", "-fsSL", url, "-o", path], check=True)
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Unexpected source version: {key}")
    path.replace(target)
    return ZipFile(target)


def prepare():
    if shutil.disk_usage(cache).free < 13 * 1024**3:
        raise RuntimeError("Reserve 8 GiB for the build plus 5 GiB free")
    db = duckdb.connect(config={"threads": 4, "memory_limit": "5GB"})
    with archive("dk") as z:
        z.extract("dk_addresses.csv", cache)
    db.execute("""set threads=1;
        create table raw as select row_number() over ()::integer as source_row,
          x::double as easting,y::double as northing,number as house_number,
          street,unit,postcode as postal_code,city as postal_town,district,region
        from read_csv('.cache/dk_addresses.csv',quote='"',header=true,all_varchar=true);
        set threads=4""")
    xy = db.sql(
        "select source_row,easting,northing from raw order by source_row"
    ).fetchnumpy()
    lon, lat = Transformer.from_crs(25832, 4326, always_xy=True).transform(
        xy["easting"], xy["northing"]
    )
    if len(lat) != 3933406 or not np.all(
        (lat > 54) & (lat < 58) & (lon > 7) & (lon < 16)
    ):
        raise ValueError("Check source count and projection")

    def save(name, query):
        tmp = cache / (name + ".tmp")
        db.execute(f"copy ({query}) to '{tmp}' (format parquet,compression zstd)")
        tmp.replace(cache / (name + ".parquet"))

    ids = xy["source_row"]
    db.register("coords", {"source_row": ids, "latitude": lat, "longitude": lon})
    save(
        "addresses",
        f"""select *, '{sources["dk"][1]}' as source_sha256
            from raw join coords using(source_row) order by region,postal_code,source_row""",
    )
    with archive("kom") as z:
        features = json.loads(z.read("Kommuneinddeling.json"))["features"]
    codes = np.full(len(lat), "", dtype="U4")
    for f in features:
        props = f["properties"]
        if props["udenforKommuneinddeling"]:
            continue
        for polygon in shape(f["geometry"]).geoms:
            a, b, c, d = polygon.bounds
            subset = np.flatnonzero((lon >= a) & (lon <= c) & (lat >= b) & (lat <= d))
            if len(subset):
                inside = shapely.contains_xy(polygon, lon[subset], lat[subset])
                codes[subset[inside]] = props["kommunekode"]
    db.register("overlay", {"source_row": ids, "code": codes})
    save(
        "municipalities",
        "select source_row,nullif(code,'') as local_government_code from overlay order by source_row",
    )
    db.execute("""copy (select local_government_code,count(*) as records,
        count(distinct (easting,northing)) as points,
        count(distinct (postal_code,street,house_number,district)) as houses,
        count(distinct (postal_code,street,house_number,district,unit)) as addresses,
        count(unit) as with_unit
        from raw join '.cache/municipalities.parquet' using(source_row)
        group by 1 order by 1) to '.cache/coverage.csv' (header)""")


if __name__ == "__main__":
    prepare()
