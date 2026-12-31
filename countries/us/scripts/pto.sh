#!/usr/bin/env bash
# Build the reviewed direct releases into a separate Florida SDB.
set -euo pipefail
cd "$(dirname "$0")/.."
unset RURAL_COUNTIES ROAD_CODES OMIT_POINTS OUTPUT_REGION OAKLAND_PARCELS BUILD_BANDS HPMS_TRIAL FL_PARCELS
codes=$(python scripts/pto.py "${1:-pinned}")
FL_CITY_HINTS=1 HOLDOUT=parcel FL_PARCELS="$codes" bash scripts/index.sh FL
