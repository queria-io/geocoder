"""Build one resumable input per INE prefix for SDB."""

import os, time, shutil, hashlib
from pathlib import Path
import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "5GB"})
root = next(Path(".cache").glob("*/READY")).parent
rev = os.getenv("REVERSE") == "1"
locality = os.getenv("LOCALITY") == "1"
model = (
    "support"
    if os.getenv("SUPPORT") == "1"
    else "reverse"
    if rev
    else "locality"
    if locality
    else "entries"
)
sql = Path(f"models/{model}.sql").read_text()
if not rev:
    sql = Path("models/norm.sql").read_text() + sql
out = Path(".cache/grid" if rev else f".cache/{model}")
out.mkdir(exist_ok=True)
tag = hashlib.sha256((root.name + sql).encode()).hexdigest()
for region in sorted(root.glob("province=*")):
    code = region.name[-2:]
    if os.getenv("REGIONS") and code not in os.environ["REGIONS"].split(","):
        continue
    path = out / (code + ".parquet")
    mark = path.with_suffix(".sha")
    if path.exists() and mark.exists() and mark.read_text() == tag:
        continue
    if shutil.disk_usage(out).free < 7 * 2**30:
        raise SystemExit("Insufficient free space")
    t = time.time()
    db.sql(f"create or replace view p as from '{region}/*.parquet'")
    db.sql(sql)
    db.sql(f"copy entries to '{path}.part' (format parquet)")
    path.with_suffix(".parquet.part").replace(path)
    mark.write_text(tag)
    print(code, round(time.time() - t, 2), path.stat().st_size, flush=True)
