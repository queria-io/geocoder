#!/usr/bin/env bash
set -euo pipefail
export REGION=${1:?region}
export DBT_SEND_ANONYMOUS_USAGE_STATS=false
if [[ $REGION == US ]]; then
  dbt run --profiles-dir . --no-partial-parse --select areas entries
else
  python scripts/region.py "$REGION"
  dbt run --profiles-dir . --no-partial-parse
fi
node_modules/.bin/sdb build
