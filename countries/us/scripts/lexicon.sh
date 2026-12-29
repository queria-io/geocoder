#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
exec 9>.cache/build.lock
flock 9
export REGION=LX DBT_SEND_ANONYMOUS_USAGE_STATS=false
dbt run --profiles-dir . --no-partial-parse --select lexicon
node_modules/.bin/sdb build
