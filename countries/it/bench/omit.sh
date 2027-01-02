#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Omit both the observations and any derived street and CAP records.
python - <<'PY'
import duckdb,shutil
db=duckdb.connect(config={'memory_limit':'2GB','threads':2})
db.execute("""copy (select k,v from '.cache/entries.parquet' where left(k,2) in ('c:','l:')) to '.cache/omit.parquet' (format parquet)""")
shutil.copyfile('.cache/matching.json','.cache/omission.json')
PY
OMISSION=1 node_modules/.bin/sdb build
INDEX_PATH=.cache/without node_modules/.bin/tsx bench/run.ts omission
python bench/score.py .cache/it-omission.json > .cache/omission-score.json
