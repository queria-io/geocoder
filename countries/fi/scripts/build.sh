#!/bin/bash
set -euo pipefail
mkdir -p .cache
exec 9>.cache/build.lock
flock -n 9
python scripts/source.py
python - <<'PY'
import os,duckdb,shutil
from pathlib import Path
if shutil.disk_usage(".").free<12_000_000_000: raise RuntimeError("Insufficient space")
db=duckdb.connect(config={"threads":4,"memory_limit":"6GB","preserve_insertion_order":False})
db.execute(Path("models/entries.sql").read_text().replace("$pilot",str(os.getenv("PILOT")=="1")))
print(db.sql("select left(k,1),count(*) from '.cache/entries.parquet' group by 1").fetchall())
PY
node_modules/.bin/sdb build
