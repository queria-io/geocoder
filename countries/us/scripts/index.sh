#!/usr/bin/env bash
set -euo pipefail
exec 9>.cache/build.lock
flock 9
export REGION=${1:?region}
export DBT_SEND_ANONYMOUS_USAGE_STATS=false
if [[ $REGION == US ]]; then
  dbt run --profiles-dir . --no-partial-parse --select areas entries
else
  python scripts/region.py "$REGION"
  dbt run --profiles-dir . --no-partial-parse --select streets addresses entries
fi
node_modules/.bin/sdb build
# Raw inputs and projection receipts live outside this rebuildable snapshot.
python -c 'from pathlib import Path; import shutil; p=Path(".sdb/sources"); p.is_dir() and shutil.rmtree(p)'
