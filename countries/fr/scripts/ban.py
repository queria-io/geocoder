"""Project a single BAN release. Keep the catalog with its receipts."""

import csv
import hashlib
import json
import re
import shutil
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from urllib.request import urlopen

import duckdb

root = Path(".cache")
url = "https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/"
for name in ["raw", "points", "receipts"]:
    (root / name).mkdir(parents=True, exist_ok=True)


def fetch(name, dest):
    time.sleep(1.1)
    temp = dest.with_suffix(".part")
    with urlopen(url + name, timeout=180) as r, temp.open("wb") as f:
        shutil.copyfileobj(r, f)
    temp.replace(dest)


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


catalog = root / "catalog"
if not catalog.exists() or "--refresh" in sys.argv:
    fetch("", catalog)
items = json.loads(
    re.search(
        '<script id="__NEXT_DATA__".*?>(.*?)</script>', catalog.read_text()
    ).group(1)
)["props"]["pageProps"]["data"]
db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
rows = []
for item in items:
    name = item["name"]
    match = re.fullmatch(r"adresses-([0-9AB]{2,3})\.csv\.gz", name)
    if not match:
        continue
    dep = match[1]
    if shutil.disk_usage(root).free < 6_000_000_000:
        raise SystemExit("Low disk")
    meta = item["fileInfo"]
    raw = root / f"raw/{dep}.gz"
    dest = root / f"points/{dep}.parquet"
    receipt = root / f"receipts/{dep}.json"
    if not raw.exists() and "--offline" in sys.argv:
        continue

    def valid(raw=raw, meta=meta):
        return (
            raw.exists()
            and raw.stat().st_size == meta["size"]
            and hashlib.md5(raw.read_bytes()).hexdigest() == meta["hash"].strip('"')
        )

    if not valid():
        if "--offline" in sys.argv:
            raise ValueError(dep)
        fetch(name, raw)
    if not valid():
        raise ValueError("Release changed, refresh catalog: " + dep)
    digest = sha(raw)
    date = (
        datetime.strptime(meta["date"][:24], "%a %b %d %Y %H:%M:%S").date().isoformat()
    )
    if meta["size"] == 20:
        import gzip

        if gzip.decompress(raw.read_bytes()):
            raise ValueError(dep)
        rows.append(
            {
                "department": dep,
                "url": url + name,
                "updated": date,
                "downloaded": datetime.fromtimestamp(
                    raw.stat().st_mtime, UTC
                ).isoformat(),
                "sha256": digest,
                "parquet": None,
                "points": 0,
                "addresses": 0,
            }
        )
        continue
    old = json.loads(receipt.read_text()) if receipt.exists() else {}
    if (
        old.get("sha256") == digest
        and old.get("updated") == date
        and dest.exists()
        and sha(dest) == old["parquet"]
    ):
        rows.append(old)
        continue
    tmp = dest.with_suffix(".part")
    db.execute(f"""copy (
        select id, numero, rep, nom_voie, code_postal, code_insee, nom_commune,
        code_insee_ancienne_commune, nom_ancienne_commune, lon::double as longitude,
        lat::double as latitude, type_position, alias, nom_ld, libelle_acheminement,
        nom_afnor, source_position, source_nom_voie, certification_commune,
        '{dep}' as department, date '{date}' as updated, '{digest}' as source_sha256,
        row_number() over () as source_row
        from read_csv('{raw}',delim=';',quote='"',escape='"',all_varchar=true,header=true,parallel=false)
        ) to '{tmp}' (format parquet, compression zstd)""")
    n, u, bad = (
        db.execute(f"""select count(*),count(distinct (code_insee,nom_voie,numero,rep)),
        count(*) filter(where id is null or code_insee is null or
        (latitude between -90 and 90 and longitude between -180 and 180) is not true)
        from read_parquet('{tmp}')""").fetchone()
    )
    if bad:
        raise ValueError((dep, bad))
    tmp.replace(dest)
    row = {
        "department": dep,
        "url": url + name,
        "updated": date,
        "downloaded": datetime.fromtimestamp(raw.stat().st_mtime, UTC).isoformat(),
        "sha256": digest,
        "parquet": sha(dest),
        "points": n,
        "addresses": u,
    }
    receipt.write_text(json.dumps(row))
    rows.append(row)
    print(dep, n, flush=True)
with (root / "sources.csv").open("w") as f:
    w = csv.DictWriter(f, fieldnames=rows[0])
    w.writeheader()
    w.writerows(rows)

if "--offline" not in sys.argv:
    actual = {p.stem for p in (root / "points").glob("*.parquet")}
    if actual != {r["department"] for r in rows if r["parquet"]}:
        raise ValueError("Unexpected department, start a clean snapshot")
