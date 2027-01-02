#!/usr/bin/env bash
# Build an optional companion index from the complete statewide road snapshot.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ ${1:-} =~ ^[A-Z]{2}$ && $1 != US ]] || exit 2
exec 9>.cache/build.lock
flock 9
unset ROAD_CODES HOLDOUT RURAL_COUNTIES
export REGION=$1 OUTPUT_REGION=B$1 OMIT_POINTS=1 BUILD_BANDS=1 DBT_SEND_ANONYMOUS_USAGE_STATS=false
python - <<'PYTHON'
import json, os
from pathlib import Path
base = Path(".cache/receipt")
st = os.environ["REGION"]
receipts = [base / f"{region}.json" for region in (st, "R" + st)]
expected = {code for p in receipts if p.is_file() for code in json.loads(p.read_bytes())["roads"]}
if not expected or not receipts[0].exists():
    raise SystemExit("Missing primary road receipt")
prefix = min(expected)[:2]
if expected != {p.stem for p in Path(".cache/roads").glob(prefix + "???.parquet")}:
    raise SystemExit("Road inputs differ from indexed counties")
PYTHON
python scripts/region.py "$REGION"
if [[ ${BAND_AREAS:-} == 1 ]]; then
  python scripts/road_areas.py
fi
dbt run --profiles-dir . --no-partial-parse --select streets addresses bands
node_modules/.bin/sdb build
if [[ ${SAVE_BANDS:-} == 1 ]]; then python scripts/save_index.py "$OUTPUT_REGION"; fi
