#!/bin/bash
# Rebuild from the pinned archives in isolation and compare the logical rows.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
test -f .cache/coverage.csv
run=$(mktemp -d "$root/.cache/rebuild.XXXXXX")
mkdir -p "$run/.cache" "$run/src"
cp .cache/{kom,dk}.zip "$run/.cache/"
cp -r scripts models sdb.config.ts package.json "$run/"
ln -s "$root/node_modules" "$run/node_modules"
unset PILOT OMIT
(
 cd "$run"
 bash scripts/build.sh
 cmp "$root/.cache/coverage.csv" .cache/coverage.csv
 python - "$root" <<'PY'
import sys
from pathlib import Path
import duckdb

db=duckdb.connect(config={"memory_limit":"5GB","threads":3})
for table in ("addresses","municipalities","entries"):
    def signature(directory):
        path=directory/".cache"/(table+".parquet")
        return db.execute("select count(*),bit_xor(hash(t)),sum(hash(t)::hugeint) from read_parquet(?) t",[str(path)]).fetchall()
    result=signature(Path.cwd())
    if result!=signature(Path(sys.argv[1])):
        raise ValueError(table+" row fingerprint changed")
    print(table, result)
PY
)
