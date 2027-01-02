"""Project building identifiers and representative points from the national RNB exports."""

import hashlib
import json
import shutil
import sys
import time
import zipfile
from pathlib import Path
from urllib.request import urlretrieve

import duckdb

cache = Path(".cache")
folder = cache / "buildings"
folder.mkdir(exist_ok=True)
catalog = cache / "rnb.json"
if not catalog.exists() or "--refresh" in sys.argv:
    urlretrieve(
        "https://www.data.gouv.fr/api/1/datasets/referentiel-national-des-batiments/",
        catalog,
    )
data = json.loads(catalog.read_text())
if "data" in data:
    data = next(
        x for x in data["data"] if x["slug"] == "referentiel-national-des-batiments"
    )
if data["license"] != "lov2":
    raise ValueError("Review licence")
db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
resources = sorted(
    [x for x in data["resources"] if x["title"].startswith("Export Départemental ")],
    key=lambda x: x["filesize"],
)
for r in resources:
    dep = r["title"].split()[-1]
    assert dep.isalnum() and r["checksum"]["type"] == "sha1"
    h = r["checksum"]["value"]
    dest = folder / (dep + ".parquet")
    meta = dest.with_suffix(".json")
    if dest.exists() and meta.exists() and json.loads(meta.read_text())["sha1"] == h:
        continue
    if shutil.disk_usage(cache).free < 6_000_000_000 + 5 * r["filesize"]:
        raise ValueError("Low disk")
    z = cache / f"RNB_{dep}.zip"
    existing = z.exists()
    if not existing:
        time.sleep(1.1)
        temp = z.with_suffix(".part")
        urlretrieve(r["url"], temp)
        temp.replace(z)
    with z.open("rb") as f:
        if hashlib.file_digest(f, "sha1").hexdigest() != h:
            raise ValueError(dep)
    csv = folder / (dep + ".csv")
    with (
        zipfile.ZipFile(z) as archive,
        archive.open(next(n for n in archive.namelist() if n.endswith(".csv"))) as src,
        csv.open("wb") as out,
    ):
        shutil.copyfileobj(src, out)
    tmp = dest.with_suffix(".part")
    db.execute(f"""copy (select rnb_id,status,'{dep}' as department,
      regexp_extract(point,'POINT ?[(]([^ ]+) ',1)::double longitude,
      regexp_extract(point,' ([^ )]+)[)]',1)::double latitude,
      '{h}' as source_sha1,date '{r["last_modified"][:10]}' updated_on
      from read_csv('{csv}',header=true,all_varchar=true,delim=';',quote='"',escape='"',max_line_size=16000000)
    ) to '{tmp}' (format parquet, compression zstd)""")
    n, u, bad = (
        db.execute(f"""select count(*),count(distinct rnb_id),count(*) filter(where
      (longitude between -180 and 180 and latitude between -90 and 90) is not true)
      from read_parquet('{tmp}')""").fetchone()
    )
    if n != u or bad:
        raise ValueError((dep, n, u, bad))
    tmp.replace(dest)
    meta.write_text(
        json.dumps(
            dict(
                dep=dep,
                n=n,
                url=r["url"],
                updated=r["last_modified"],
                sha1=h,
                bytes=z.stat().st_size,
            )
        )
    )
    csv.unlink()
    if not existing:
        z.unlink()
    print(dep, n, flush=True)
