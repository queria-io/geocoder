#!/usr/bin/env bash
# Compare the same Michigan roads with and without county parcel centers.
set -euo pipefail
cd "$(dirname "$0")/.."
unset RURAL_COUNTIES ROAD_CODES OMIT_POINTS OUTPUT_REGION OAKLAND_PARCELS BUILD_BANDS HPMS_TRIAL
python scripts/oakland.py
HOLDOUT=control OUTPUT_REGION=baseline/MI bash scripts/index.sh MI
HOLDOUT=parcel OAKLAND_PARCELS=1 bash scripts/index.sh MI
