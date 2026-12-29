#!/usr/bin/env bash
set -euo pipefail
exec 9>.cache/build.lock
flock 9
export REGION=US DBT_SEND_ANONYMOUS_USAGE_STATS=false
python scripts/geography.py
dbt run --profiles-dir . --no-partial-parse --select boundaries names
cd geography
../node_modules/.bin/sdb build
