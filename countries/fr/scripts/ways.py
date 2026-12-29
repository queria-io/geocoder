"""Observed BAN number extents. One row per municipality, postal area and exact road label."""

import csv
import shutil
import sys
from pathlib import Path

import duckdb

root = Path(".cache")
folder = root / "ways"
folder.mkdir(exist_ok=True)
db = duckdb.connect(config={"memory_limit": "1300MB", "threads": 1})
db.execute(Path("macros/keys.sql").read_text())
for r in csv.DictReader((root / "sources.csv").read_text().splitlines()):
    dep = r["department"]
    if not r["parquet"] or (len(sys.argv) > 1 and dep not in sys.argv[1:]):
        continue
    if shutil.disk_usage(root).free < 6_000_000_000:
        raise SystemExit("Reserve")
    p = root / "points" / f"{dep}.parquet"
    out = folder / p.name
    if out.exists() and out.stat().st_mtime > max(
        t.stat().st_mtime for t in [Path(__file__), Path("macros/keys.sql"), p]
    ):
        continue
    temp = out.with_suffix(".part")
    db.execute(f"""copy (with a as (
 select *,try_cast(numero as integer) as n from read_parquet('{p}')
 where code_postal is not null and nom_voie is not null)
 select department,code_insee,code_postal,nom_voie,norm(nom_voie) as cle,
 min(nom_afnor) as nom_afnor,count(*) as points,
 min(n) filter(where n%2=0) as pair_min,max(n) filter(where n%2=0) as pair_max,
 min(n) filter(where n%2=1) as impair_min,max(n) filter(where n%2=1) as impair_max,
 count(distinct n) as numeros, median(longitude) as longitude,median(latitude) as latitude,
 min(updated) as updated,min(source_sha256) as source_sha256
 from a group by all) to '{temp}' (format parquet,compression zstd)""")
    count, total, lo, hi = db.execute(
        f"select count(*),sum(points),min(source_sha256),max(source_sha256) from read_parquet('{temp}')"
    ).fetchone()
    if count and (lo != hi or lo != r["sha256"]):
        raise ValueError(dep)
    temp.replace(out)
    print(dep, count, total, flush=True)
