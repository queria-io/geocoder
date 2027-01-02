#!/usr/bin/env bash
# Build paired Florida indexes outside the default Worker distribution.
set -euo pipefail
cd "$(dirname "$0")/.."
unset RURAL_COUNTIES ROAD_CODES OMIT_POINTS OUTPUT_REGION OAKLAND_PARCELS BUILD_BANDS HPMS_TRIAL FL_PARCELS
codes=${1:-12027,12037}
python scripts/florida.py "$codes"
HOLDOUT=control OUTPUT_REGION=baseline/FL bash scripts/index.sh FL
FL_CITY_HINTS=${FL_CITY_HINTS:-1} HOLDOUT=parcel FL_PARCELS="$codes" bash scripts/index.sh FL
