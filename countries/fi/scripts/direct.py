"""Project verified open_address CSV pages to the common postal partitions."""

from pathlib import Path
import csv
import hashlib
import json
import re
import shutil
import tempfile

import duckdb
from pyproj import Transformer

ROOT = Path(".cache/ryhti-direct")
VERSION = "2026-12-30"
TARGET = ROOT / "addresses"
FIELDS = """address_key building_key address_name_fin address_name_swe address_number
number_part_of_address_number subdivision_letter_of_address_number
number_part_of_address_number2 subdivision_letter_of_address_number2
postal_code postal_office_fin postal_office_swe municipality_number modified_timestamp_utc""".split()
POINT = re.compile(r"POINT\s*\(\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*\)")
transform = Transformer.from_crs(3067, 4326, always_xy=True)


def project(page, writer):
    records, east, north = [], [], []
    with page.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            point = POINT.fullmatch(row["location_geometry_data"])
            if row["location_srid"] != "3067" or not point:
                raise ValueError(
                    f"Unexpected geometry in {page.name} row {len(records) + 1}"
                )
            records.append([row[k] for k in FIELDS])
            east.append(float(point[1]))
            north.append(float(point[2]))
    lon, lat = transform.transform(east, north, errcheck=True)
    for values, x, y in zip(records, lon, lat, strict=True):
        writer.writerow([*values, round(x, 7), round(y, 7), "Syke Ryhti " + VERSION])
    return len(records)


def run():
    manifest = json.loads(Path("models/ryhti-pages.json").read_text())
    if manifest != json.loads((ROOT / "verified.json").read_text()):
        raise ValueError("Unreviewed delivery")
    if shutil.disk_usage(ROOT).free < 8_000_000_000:
        raise RuntimeError("Insufficient space")
    with tempfile.TemporaryDirectory(dir=ROOT) as d:
        tmp = Path(d)
        db = duckdb.connect(config={"memory_limit": "5GB", "threads": 3})
        with (tmp / "points.csv").open("w", newline="") as out:
            writer = csv.writer(out)
            writer.writerow([*FIELDS, "longitude", "latitude", "source"])
            count = 0
            for name, digest in sorted(manifest["pages"].items()):
                page = ROOT / "raw" / name
                if hashlib.sha256(page.read_bytes()).hexdigest() != digest:
                    raise ValueError("Page hash mismatch " + name)
                count += project(page, writer)
        if count != manifest["count"]:
            raise ValueError("Incomplete snapshot")
        db.execute(f"""copy (
          select * replace(longitude::double as longitude,latitude::double as latitude),
                 left(postal_code,2) as district
          from read_csv('{tmp}/points.csv',all_varchar=true,header=true,delim=',',quote='"',escape='"')
        ) to '{tmp}/parts' (format parquet,partition_by(district),compression zstd)""")
        db.execute(f"""create view delivery as select * from
          read_parquet('{tmp}/parts/*/*.parquet', hive_partitioning=false)""")
        stats = db.sql("""select count(*),count(distinct address_key),count(building_key),
          countif(latitude between 59 and 71 and longitude between 19 and 32),
          countif(source='Syke Ryhti 2026-12-30')
          from delivery""").fetchall()[0]
        if stats != (count,) * 5:
            raise ValueError(("Invalid delivery", stats))
        if TARGET.exists():
            db.execute(f"""create view prior as select * from
              read_parquet('{TARGET}/*/*.parquet',hive_partitioning=false)""")
            if db.sql("""select count(*) from prior a full join delivery b
                    using(address_key) where a is distinct from b""").fetchall()[0][0]:
                raise ValueError(
                    "Cached projection differs. Use a clean build directory."
                )
        else:
            (tmp / "parts").rename(TARGET)
        print("Verified direct rows", count, flush=True)


if __name__ == "__main__":
    run()
