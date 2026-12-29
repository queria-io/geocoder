"""Verify locked releases and materialize neutral, source-specific projections."""

import csv
import hashlib
import xml.etree.ElementTree as ET
import json
import shutil
import subprocess
import time
import zipfile
from pathlib import Path

import duckdb
import pyproj

cache = Path(".cache")
cache.mkdir(exist_ok=True)
db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
sources = json.loads(Path("sources.json").read_text())


def hamburg(source, target):
    with target.open("w", newline="") as out:
        writer = csv.writer(out, delimiter=";")
        writer.writerow(
            ["oid", "street", "house", "suffix", "plz", "locality", "x", "y"]
        )
        for _, item in ET.iterparse(source):
            if not item.tag.endswith("}adressen"):
                continue
            point = item.find(".//{*}Point")
            if point.get("srsName") != "EPSG:25832":
                raise ValueError("Unexpected Hamburg CRS")
            coords = point.findtext("{*}pos").split()
            fields = [
                item.findtext("{*}" + name)
                for name in ("strname", "hausnr", "zusatz", "plz", "portsname")
            ]
            writer.writerow(
                [item.attrib["{http://www.opengis.net/gml}id"], *fields, *coords]
            )
            item.clear()


def regional_sql(region):
    # Missing upstream IDs use a one-based data row within the locked file.
    layouts = {
        "HH": (
            "oid",
            "'P'",
            "'Hamburg'",
            "NULL",
            "street",
            "house",
            "suffix",
            "plz",
            "x",
            "y",
        ),
        "NW": (
            "row_number() over ()::varchar",
            "'P'",
            "'Wesel'",
            "STADTTEIL",
            "STRASSENNAME",
            "HAUSNR",
            "HAUSNR_ZU",
            "PLZ",
            "RW",
            "HW",
        ),
        "HE": (
            "column01",
            "column02",
            "'Frankfurt am Main'",
            "column17",
            "column13",
            "column09",
            "column10",
            "column14",
            "column11",
            "column12",
        ),
        "RP": (
            "OID",
            "QUA",
            "GMD",
            "OTT",
            "STR",
            "HNR",
            "ADZ",
            "NULL",
            "OSTWERT",
            "NORDWERT",
        ),
        "NI": (
            "row_number() over ()::varchar",
            "'G'",
            "city",
            "NULL",
            "street",
            "number",
            "NULL",
            "NULL",
            "X",
            "Y",
        ),
        "MV": (
            "row_number() over ()::varchar",
            "'P'",
            "city",
            "district",
            "street",
            "number",
            "NULL",
            "NULL",
            "X",
            "Y",
        ),
    }
    oid, quality, city, district, street, house, suffix, plz, x, y = layouts[region]
    sep = "," if region in ("MV", "NI") else ";"
    postal = "column15" if region == "HE" else "NULL"
    if region == "HH":
        postal = "locality"
    if region == "MV":
        # The parcel join supplies a cadastral area and a county. Only an
        # independent city identifies the municipality at county level.
        postal = "city"
        city = """case when district like 'Landeshauptstadt %' or district like 'Hanse- und Universitätsstadt %'
                  then regexp_replace(district,'^(Landeshauptstadt|Hanse- und Universitätsstadt) ','') end"""
    header = "header=false, skip=1" if region == "HE" else "header=true"
    return f"""select {oid} as oid,{quality} as quality,'{region}' as state,
      {city} as municipality, {district}::varchar as district,{street} as street,
      {house} as house,{suffix}::varchar as suffix,{plz}::varchar as plz,
      {postal}::varchar as locality,
      {region}0(replace({x},',','.')::double,replace({y},',','.')::double) as lon,
      {region}1(replace({x},',','.')::double,replace({y},',','.')::double) as lat
      from read_csv('.cache/input.txt', delim='{sep}',{header},quote='"',escape='"',all_varchar=true,parallel=false)"""


def project(region):
    meta = sources[region]
    path = cache / (region + (".zip" if meta["member"] else ".csv"))
    dest = cache / (region + ".parquet")
    if shutil.disk_usage(cache).free < 7_000_000_000:
        raise RuntimeError("Insufficient staging space")
    if not path.exists():
        time.sleep(1.1)
        tmp = path.with_suffix(".part")
        subprocess.run(["curl", "-fsSL", meta["url"], "-o", tmp], check=True)
        tmp.replace(path)
    with path.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    if digest != meta["sha256"]:
        raise ValueError(
            f"{region} release changed: {digest}. Check terms and update sources.json"
        )
    compatible = region != "MV" or (
        dest.exists()
        and db.sql(f"select count(locality) = count(*) from '{dest}'").fetchall()[0][0]
    )
    if (
        dest.exists()
        and compatible
        and db.execute(
            f"select count(*) from '{dest}' where sha256='{digest}'"
        ).fetchall()[0][0]
        == meta.get("rows")
    ):
        return
    raw = cache / "input.txt"
    if not meta["member"]:
        shutil.copyfile(path, raw)
    else:
        with (
            zipfile.ZipFile(path) as z,
            z.open(meta["member"]) as src,
        ):
            if region == "HH":
                hamburg(src, raw)
            else:
                with raw.open("wb") as f:
                    shutil.copyfileobj(src, f)
    if region == "DE":
        # Blank accuracy includes bulk mail recipients. Retain only rated places.
        sql = """select * from (select row_number() over () as source_row, column01 as plz, column02 as locality,
        column04 as state, column09::double as lat, column10::double as lon, column11 as accuracy
        from read_csv('.cache/input.txt', delim='\t', header=false, quote='', all_varchar=true, parallel=false)) where state is not null and accuracy is not null"""
    else:
        transform = pyproj.Transformer.from_crs(meta["epsg"], 4326, always_xy=True)
        for axis in (0, 1):
            # Bind the axis separately for each vectorized function.
            def component(i):
                return lambda x, y: transform.transform(x.to_numpy(), y.to_numpy())[i]

            db.create_function(
                region + str(axis),
                component(axis),
                ["DOUBLE", "DOUBLE"],
                "DOUBLE",
                type="arrow",
            )
        city = "'Berlin'" if region == "BE" else "column10"
        sql = f"""select column01 as oid, column02 as quality, '{region}' as state,
        {city} as municipality, column12 as district, column14 as street, column15 as house,
        column16 as suffix, column20 as plz, column21 as locality,
        {region}0(column18::double,column19::double) as lon,
        {region}1(column18::double,column19::double) as lat
        from read_csv('.cache/input.txt', delim=';', header=false, skip={int(region != "BE")},
        quote='', all_varchar=true)"""
        if region in ("NW", "NI", "HE", "RP", "MV", "HH"):
            sql = regional_sql(region)
    tmp = dest.with_suffix(".tmp.parquet")
    db.execute(
        f"copy (select *, '{digest}' as sha256 from ({sql})) to '{tmp}' (format parquet, compression zstd)"
    )
    n, bad = db.execute(
        f"select count(*), count(*) filter(where not coalesce(lat between 47 and 56 and lon between 5 and 16,false)) from '{tmp}'"
    ).fetchall()[0]
    print(region, n, bad, flush=True)
    if bad or not n or n != meta.get("rows", n):
        raise ValueError("Check coordinates and release count")
    tmp.replace(dest)
    raw.unlink()


if __name__ == "__main__":
    for region in sources:
        project(region)
