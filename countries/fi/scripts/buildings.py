"""Optional Ryhti building enrichment. Stage serially and pin a complete delivery."""

import csv, hashlib, json, shutil, time, urllib.request
from pathlib import Path

URL = "https://paikkatiedot.ymparisto.fi/geoserver/ryhti_building/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=ryhti_building:open_building&outputFormat=csv&propertyName=building_key,main_purpose,municipality_number,apartment_count,floor_area,modified_timestamp_utc&sortBy=building_key"
root = Path(".cache/buildings")
pin = Path("models/buildings.json")
expected = 3822649
page = 100000


def pages():
    root.mkdir(parents=True, exist_ok=True)
    known = json.loads(pin.read_text()) if pin.exists() else {}
    hashes = {}
    last = ""
    count = 0
    for i in range((expected + page - 1) // page):
        path = root / f"{i:03}.csv"
        tmp = path.with_suffix(".part")
        if not path.exists():
            if shutil.disk_usage(root).free < 6000000000:
                raise RuntimeError("Insufficient free space")
            time.sleep(1.2)
            with (
                urllib.request.urlopen(
                    f"{URL}&count={page}&startIndex={i * page}", timeout=240
                ) as r,
                tmp.open("wb") as f,
            ):
                shutil.copyfileobj(r, f, 1024 * 1024)
        src = path if path.exists() else tmp
        with src.open("rb") as f:
            sha = hashlib.file_digest(f, "sha256").hexdigest()
        if known and known.get(path.name) != sha:
            raise ValueError(
                "Live building revision changed. Review the new snapshot separately."
            )
        with src.open(encoding="utf-8-sig") as f:
            rows = csv.DictReader(f)
            n = 0
            for row in rows:
                key = row["building_key"]
                if not key or key <= last or row["apartment_count"] is None:
                    raise ValueError(f"Nonmonotone or truncated building page {i}")
                last = key
                n += 1
            if n != min(page, expected - count):
                raise ValueError(f"Unexpected page size {n} for page {i}")
        if src == tmp:
            src.rename(path)
        hashes[path.name] = sha
        count += n
        print(i, count, sha, flush=True)
    if not known:
        (root / "buildings.json").write_text(json.dumps(hashes, indent=2) + "\n")


def project(addresses=".cache/ryhti-20260930"):
    import duckdb

    db = duckdb.connect(config={"threads": 3, "memory_limit": "6GB"})
    db.execute(r"""copy (
       select building_key,municipality_number,main_purpose,apartment_count::integer apartment_count,
              floor_area::double floor_area,modified_timestamp_utc,
              point_location_srid, point_location_geometry_data,
              regexp_extract(filename,'[0-9]{3}\.csv$') source_file,
              'Syke Ryhti open_building' as source
       from read_csv('.cache/buildings/*.csv',all_varchar=true,filename=true)
    ) to '.cache/open_building.parquet' (format parquet,compression zstd)""")
    counts = db.sql("""select count(*), count(distinct building_key),countif(apartment_count>0)
          from '.cache/open_building.parquet'""").fetchall()[0]
    if counts[:2] != (expected, expected):
        raise ValueError("Expected one row per building")
    print("building totals", counts)
    db.read_parquet(addresses + "/*/*.parquet", hive_partitioning=False).create_view(
        "addresses"
    )
    db.execute("""copy (
      select a.municipality_number,count(*) address_rows,count(b.building_key) joined,
        countif(apartment_count>0) with_apartments,countif(apartment_count>1) with_multiple
      from addresses a
      left join '.cache/open_building.parquet' b using(building_key)
      group by 1 order by 1) to '.cache/join.csv' (header)""")


if __name__ == "__main__":
    pages()
    project()
