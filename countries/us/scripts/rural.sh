#!/usr/bin/env bash
# Build a separate regional snapshot from existing road and point inputs.
set -euo pipefail
cd "$(dirname "$0")/.."
state=${1:?state}
shift
if [[ ${OAKLAND_PARCELS:-} == 1 ]]; then
  python scripts/oakland.py
fi
python scripts/rural.py "$@"
unset ROAD_CODES OMIT_POINTS OUTPUT_REGION HOLDOUT
export RURAL_COUNTIES=$(IFS=,; echo "$*")
bash scripts/index.sh "$state"
