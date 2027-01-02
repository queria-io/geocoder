#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export WITHOUT_ROADS=1
python - <<'PY'
import duckdb
duckdb.connect(config={"memory_limit":"512MB"}).execute("""
copy (select * from '.cache/entries.parquet' where not starts_with(k,'r:'))
 to '.cache/postal-only.parquet' (format parquet)""")
PY
../../worker/node_modules/.bin/sdb build >&2
../../worker/node_modules/.bin/tsx bench/evaluate.ts road
