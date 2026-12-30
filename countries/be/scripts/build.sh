#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${BE_DATA:?Set BE_DATA to an absolute private cache directory}"
: "${BE_DATASET:?Set BE_DATASET to the be_bosa project directory}"
[[ $BE_DATA = /* && $BE_DATASET = /* ]]
mkdir -p .cache "$BE_DATA"
npm ci
(cd "$BE_DATASET" && python fetch.py && python postal.py && dbt build --profiles-dir . && python verify.py)
if [[ -n ${VERVIERS_DATA:-} ]]; then
  : "${VERVIERS_DATASET:?Set VERVIERS_DATASET to the municipal project}"
  [[ $VERVIERS_DATA = /* ]]
  (cd "$VERVIERS_DATASET" && python fetch.py && dbt build --profiles-dir .)
fi
if [[ -n ${NAMUR_ROADS:-} ]]; then
  : "${NAMUR_PROJECT:?Set NAMUR_PROJECT to the municipal road project}"
  [[ $NAMUR_ROADS = /* ]]
  (cd "$NAMUR_PROJECT" && NAMUR_DATA="$NAMUR_ROADS" python roads.py)
fi
python scripts/coverage.py
python scripts/entries.py
python bench/postal_audit.py
if [[ -n ${NAMUR_ROADS:-} ]]; then python bench/road_audit.py; fi
if [[ -n ${VERVIERS_DATA:-} ]]; then python bench/municipal.py; fi
node_modules/.bin/sdb build
node_modules/.bin/tsc
python bench/municipal_test.py
python bench/test_roads.py
node bench/test.mjs
node bench/estimate.test.mjs
SMOKE=1 node bench/local.mjs be 0
