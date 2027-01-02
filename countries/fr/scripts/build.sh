#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .cache
exec 9>.cache/build.lock
flock 9
export DBT_SEND_ANONYMOUS_USAGE_STATS=false
npm ci
python scripts/ban.py --refresh
dbt build --profiles-dir . --no-version-check
python scripts/entries.py
python scripts/aux.py
AUXILIARY=1 node_modules/.bin/sdb build
python scripts/topo.py
python scripts/aliases.py
python scripts/places.py
LOCALITIES=1 node_modules/.bin/sdb build
# Finish with the primary index so its read limits remain in the generated client.
node_modules/.bin/sdb build
python scripts/verify.py
