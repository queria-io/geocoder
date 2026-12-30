"""Prepare the shared Syke snapshot. Run from countries/fi."""

from pathlib import Path
import zlib, hashlib, shutil, zipfile, urllib.request, time
import duckdb

root = Path(".cache")
root.mkdir(exist_ok=True)
db = duckdb.connect(config={"memory_limit": "6GB", "threads": 4})


def fetch(name, url, digest):
    path = root / name
    tmp = path.with_suffix(".part")
    if not path.exists():
        if shutil.disk_usage(root).free < 8_000_000_000:
            raise RuntimeError("Insufficient space")
        time.sleep(1.1)
        with urllib.request.urlopen(url, timeout=180) as r, tmp.open("wb") as f:
            shutil.copyfileobj(r, f, 1024 * 1024)
    with (path if path.exists() else tmp).open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != digest:
            raise ValueError(f"Review changed source {name}")
    if not path.exists():
        tmp.replace(path)
    return path


def prepare():
    archive = fetch(
        "fi.zip",
        "https://data.openaddresses.io/cache/uploads/jeffdefacto/2026-09-30-z05q7/open_address.csv.zip",
        "6fb197115bd2b294c53efc9251c0dc6137cbf49ab5cd68863ddc850ab866b04b",
    )
    target = root / "ryhti-20260930"
    if not target.exists():
        with zipfile.ZipFile(archive) as z:
            csv = root / "open_address.csv"
            crc = 0
            if csv.exists():
                with csv.open("rb") as f:
                    for block in iter(lambda: f.read(1048576), b""):
                        crc = zlib.crc32(block, crc)
            if crc != z.getinfo(csv.name).CRC:
                z.extract(csv.name, root)
        db.execute("""copy (select address_key, building_key, address_name_fin, address_name_swe,
            address_number, number_part_of_address_number, subdivision_letter_of_address_number,
            number_part_of_address_number2, subdivision_letter_of_address_number2, postal_code, postal_office_fin, postal_office_swe, municipality_number,
            modified_timestamp_utc, x::double longitude, y::double latitude,
            'Syke Ryhti 2026-09-30' as source, left(postal_code,2) as district
            from read_csv('.cache/open_address.csv', all_varchar=true))
            to '.cache/staging' (format parquet, partition_by(district), overwrite, compression zstd)""")
        (root / "staging").rename(target)
        (root / "open_address.csv").unlink()
    db.execute(
        "create view points as select * from read_parquet('.cache/ryhti-20260930/*/*.parquet',hive_partitioning=false, union_by_name=true)"
    )
    assert db.sql("""select count(*)=3862373 and count(distinct address_key)=count(*)
        and count(building_key)=count(*) and countif(latitude between 59 and 71 and longitude between 19 and 32)=count(*) from points""").fetchall()[
        0
    ][0]
    db.execute("""copy (select municipality_number, count(*) points, count(distinct building_key) buildings,
        count(distinct (postal_code,coalesce(address_name_fin,address_name_swe),number_part_of_address_number, subdivision_letter_of_address_number,number_part_of_address_number2, subdivision_letter_of_address_number2)) filter(number_part_of_address_number is not null) addresses,
        countif(number_part_of_address_number is null) unnumbered from points group by 1 order by 1)
        to '.cache/municipality.csv' (header)""")


if __name__ == "__main__":
    prepare()
