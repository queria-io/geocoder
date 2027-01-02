#!/bin/bash
set -euo pipefail
mkdir -p .cache
exec 9>.cache/build.lock
flock -n 9
if [[ "${RYHTI_DIRECT:-0}" == 1 ]]; then
    if [[ "${PILOT:-0}" == 1 || "${BUILDINGS:-0}" == 1 ]]; then
        echo "The direct snapshot requires a full address-only build." >&2
        exit 1
    fi
    python scripts/ryhti-pages.py
    python scripts/direct.py
else
    python scripts/source.py
fi
python scripts/municipalities.py
if [[ "${BUILDINGS:-0}" = 1 ]]; then python scripts/buildings.py; fi
python - <<'PY'
import os,duckdb,shutil
from pathlib import Path
if shutil.disk_usage(".").free<12_000_000_000: raise RuntimeError("Insufficient space")
db=duckdb.connect(config={"threads":4,"memory_limit":"6GB","preserve_insertion_order":False})
if os.getenv("BUILDINGS")=="1":
    db.execute("create view building_info as select building_key,apartment_count from '.cache/open_building.parquet'")
else:
    db.execute("create view building_info as select null::varchar building_key, null::integer apartment_count where false")
direct=os.getenv("RYHTI_DIRECT")=="1"
points=".cache/ryhti-direct/addresses" if direct else ".cache/ryhti-20260930"
entries=".cache/ryhti-direct/entries.parquet" if direct else ".cache/entries.parquet"
db.execute(f"create view address_data as select * from read_parquet('{points}/*/*.parquet',hive_partitioning=false)")
db.execute(Path("models/normalize.sql").read_text())
sql=Path("models/entries.sql").read_text().replace("$pilot",str(os.getenv("PILOT")=="1"))
db.execute(sql.replace("$entries",entries))
print(db.sql(f"select left(k,1),count(*) from '{entries}' group by 1").fetchall())
PY
node_modules/.bin/sdb build
