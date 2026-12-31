#!/usr/bin/env bash
set -euo pipefail
exec 9>.cache/build.lock
flock 9
export REGION=${1:?region}
if [[ ${NBI_PR_TRIAL:-} == 1 || ${PR_ZONE_TRIAL:-} == 1 ]]; then
  [[ $REGION == PR && ${HPMS_TRIAL:-} == 1 && -z ${OUTPUT_REGION:-}${RURAL_COUNTIES:-}${LOCAL_SITES:-}${OMIT_POINTS:-}${HOLDOUT:-} ]] || exit 2
fi
if [[ ${USGS_PR_TRIAL:-} == 1 ]]; then
  [[ $REGION == PR && -z ${OUTPUT_REGION:-}${RURAL_COUNTIES:-}${LOCAL_SITES:-}${OMIT_POINTS:-}${HOLDOUT:-} ]] || exit 2
  export HOLDOUT=trial
fi
if [[ ${HPMS_TRIAL:-} == 1 ]]; then
  [[ $REGION == PR ]] || exit 2
  export HOLDOUT=trial
  python scripts/hpms.py
  if [[ ${PR_ZONE_TRIAL:-} == 1 ]]; then python scripts/pr_zones.py; fi
  if [[ ${NBI_PR_TRIAL:-} == 1 ]]; then python scripts/pr_bridges.py; fi
fi
export DBT_SEND_ANONYMOUS_USAGE_STATS=false
if [[ $REGION == US ]]; then
  if [[ ${PLACE_BOUNDS:-} == 1 ]]; then python scripts/place_bounds.py; fi
  dbt run --profiles-dir . --no-partial-parse --select areas entries
else
  python scripts/region.py "$REGION"
  extra=()
  if [[ -n ${POINT_SUPPORT:-} ]]; then
    python scripts/site_aliases.py
    extra+=(point_support)
  fi
  dbt run --profiles-dir . --no-partial-parse --select streets addresses entries "${extra[@]}"
fi
node_modules/.bin/sdb build
# Raw inputs and projection receipts live outside this rebuildable snapshot.
python -c 'from pathlib import Path; import shutil; p=Path(".sdb/sources"); p.is_dir() and shutil.rmtree(p)'
