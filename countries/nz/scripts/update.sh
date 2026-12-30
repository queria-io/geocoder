#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .cache src
exec 9>.cache/update.lock
flock 9
if [ -z "${NZ_ADDRESSES:-}" ]; then
  dataset=${NZ_DATASET:?Set NZ_DATASET to the LINZ ingestion directory}
  bash "$dataset/build.sh" "$PWD/.cache/inputs"
  NZ_ADDRESSES=$(cat .cache/inputs/current)
  export NZ_LOCALITIES=$(cat .cache/inputs/current-localities)
  export NZ_ROADS=$(cat .cache/inputs/current-roads)
fi
python scripts/entries.py "$NZ_ADDRESSES"
node_modules/.bin/sdb build
python scripts/places.py "$NZ_ADDRESSES"
PLACES=1 node_modules/.bin/sdb build
npm run bundle
