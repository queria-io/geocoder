"""Build the January 2026 INE street range and census section tables."""

import argparse
import csv
import hashlib
from pathlib import Path
import shutil
import subprocess
import time
import urllib.request
import zipfile

import duckdb

root = Path(".cache/ine")
root.mkdir(parents=True, exist_ok=True)
base = "https://www.ine.es/prodyser/"
archives = {
    "streets": (
        "callejero/caj_esp/caj_esp_012026.zip",
        "e168e6b601f8c96a3ad5a42f452ce10def33fc109389a85d6632db86b2ea1fb2",
    ),
    "areas": (
        "cartografia/seccionado_2026.zip",
        "3132a7ea07eaf6183b59f66bfbbf7d379662e9cf2759284358e88cedcc035ed2",
    ),
}
db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})


def fetch(name):
    url, sha = archives[name]
    path = root / (name + ".zip")
    tmp = path.with_suffix(".part")
    if not path.exists():
        if shutil.disk_usage(root).free < 7 * 2**30:
            raise OSError("Insufficient free space")
        time.sleep(1.1)
        with (
            urllib.request.urlopen(base + url, timeout=120) as response,
            tmp.open("wb") as out,
        ):
            shutil.copyfileobj(response, out, 1024 * 1024)
    with (path if path.exists() else tmp).open("rb") as data:
        if hashlib.file_digest(data, "sha256").hexdigest() != sha:
            raise ValueError(f"Unexpected {name} revision")
    if not path.exists():
        tmp.replace(path)
    return path


def save(table, sha):
    path = root / (table + ".parquet")
    part = path.with_suffix(".tmp")
    db.sql(f"""copy (select *, '{sha}' as archive_sha256 from {table}
    order by row_id) to '{part}' (format parquet,compression zstd)""")
    part.replace(path)


def streets():
    # Official Dis_nuevo field boundaries are byte positions, including padding.
    with zipfile.ZipFile(fetch("streets")) as z:
        for name, width, count, columns in [
            (
                "vias",
                132,
                906194,
                dict(ine_mun=(0, 5), cvia=(47, 52), tvia=(52, 57), nvia=(57, 107)),
            ),
            (
                "tram",
                273,
                1527547,
                dict(
                    ine_mun=(0, 5),
                    dist=(70, 72),
                    secc=(72, 75),
                    lsecc=(75, 76),
                    cun=(78, 85),
                    cvia=(160, 165),
                    cpsvia=(190, 195),
                    cpos=(257, 262),
                    tinum=(262, 263),
                    ein=(263, 267),
                    cein=(267, 268),
                    esn=(268, 272),
                    cesn=(272, 273),
                ),
            ),
        ]:
            path = root / (name + ".csv")
            with (
                z.open("caj_esp_012026/" + name.upper() + ".D251231.G260303") as data,
                path.open("w", newline="", encoding="utf8") as output,
            ):
                writer = csv.writer(output)
                writer.writerow(["row_id", *columns])
                n = 0
                for n, row in enumerate(data, 1):
                    if len(row) != width + 2 or not row.endswith(b"\r\n"):
                        raise ValueError(f"Record layout changed at {name} {n}")
                    writer.writerow(
                        [
                            n,
                            *(
                                row[i:j].strip().decode("latin1")
                                for i, j in columns.values()
                            ),
                        ]
                    )
                if n != count:
                    raise ValueError(f"Unexpected {name} row count {n}")
            db.sql(f"""create temp table {name} as select row_id::integer row_id,* exclude(row_id)
            from read_csv('{path}',header=true,all_varchar=true,delim=',',quote='"',escape='"')""")
            save(name, archives["streets"][1])
            path.unlink()
            print(name, n, flush=True)


def sections():
    with zipfile.ZipFile(fetch("areas")) as z:
        for name in z.namelist():
            if name.lower().endswith((".dbf", ".prj", ".cpg", ".shx", ".shp")):
                with z.open(name) as src, (root / Path(name).name).open("wb") as dst:
                    shutil.copyfileobj(src, dst)
    path = root / "sections.csv"
    with path.open("w") as output:
        subprocess.run(
            [
                "/usr/bin/python3",
                "scripts/section_points.py",
                root / "SECC_CE_20260101.shp",
            ],
            stdout=output,
            check=True,
        )
    db.sql(
        f"""create temp table sections as select row_id::int row_id,cusec,cumun,nmun,longitude::double longitude,latitude::double latitude,radius_m::int radius_m from read_csv('{path}',header=true,all_varchar=true)"""
    )
    save("sections", archives["areas"][1])
    path.unlink()


def build():
    for table in ("sections", "vias", "tram"):
        db.sql(f"create or replace view src_{table} as from '{root}/{table}.parquet'")
    if db.sql(
        "select count(*),count(distinct cusec),count(distinct left(cusec,2)) from src_sections"
    ).fetchall()[0] != (36669, 36669, 52):
        raise ValueError("Unexpected census coverage")
    if (
        db.sql("select count(distinct (ine_mun,cvia)) from src_vias").fetchall()[0][0]
        != 906194
    ):
        raise ValueError("Duplicate street codes")
    import lines

    sql = Path("models/ine.sql").read_text()
    db.sql(Path("models/ine_normalize.sql").read_text())
    features = lines.shapes()
    lines.borders(db, features)
    lines.roads(db, features)
    db.sql(sql)
    db.sql(
        f"copy (select * from entries order by k,v) to '{root}/entries.tmp' (format parquet)"
    )
    (root / "entries.tmp").replace(root / "entries.parquet")
    print(db.sql("select count(*),count(distinct k) from entries").fetchall()[0])


if __name__ == "__main__":
    import cdau

    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--tables-only",
        action="store_true",
        help="Prepare reusable INE tables without the regional overlay",
    )
    args = parser.parse_args()
    streets()
    sections()
    if not args.tables_only:
        cdau.main()
        build()
