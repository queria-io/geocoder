#!/usr/bin/env bash
# Refresh one state without replacing the default index.
set -euo pipefail
cd "$(dirname "$0")/.."
unset RURAL_COUNTIES ROAD_CODES OMIT_POINTS OUTPUT_REGION OAKLAND_PARCELS FL_PARCELS BUILD_BANDS HPMS_TRIAL LOCAL_SITES
state=${1:?state}
mapfile -t keys < <(python -c 'import sys;sys.path.insert(0,"scripts");from open_points import sources
for key,s in sources.items():
    if s["state"]==sys.argv[1]:print(key)' "$state")
((${#keys[@]}))
python scripts/open_points.py "${keys[@]}"
HOLDOUT=sites LOCAL_SITES=$(IFS=,; echo "${keys[*]}") bash scripts/index.sh "$state"
