#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export STATCAN_GEO="${STATCAN_GEO:-$PWD/.cache/data}"
mkdir -p .cache public
exec 9>.cache/build.lock
flock 9
if [[ ${STAGED:-0} != 1 ]]; then
  python "${STATCAN_REPO:-../../../dataset-statcan}/pipelines/geo.py" "$STATCAN_GEO"
fi
python scripts/notices.py "$STATCAN_GEO"
for REGION in ${REGIONS:-NU NT MB YT NL PE SK NB BC NS QC AB ON}; do
  export REGION
  [[ $REGION =~ ^[A-Z]{2}$ ]]
  (( $(df -Pk . | awk 'NR==2 {print $4}') > 10500000 ))
  files=(scripts/project.py models/entries.sql src/forms.json sdb.config.ts package-lock.json "$STATCAN_GEO/nrn/$REGION.ok")
  if [[ $REGION == YT ]]; then
    python scripts/yukon.py "$STATCAN_GEO"
    files+=(models/yukon.sql "$STATCAN_GEO/yukon/Civic_Address_Point.ok")
  elif [[ $REGION != NL && $REGION != NU ]]; then
    files+=("$STATCAN_GEO/oda/$REGION.ok")
  fi
  signature=$(cat "${files[@]}" | sha256sum)
  signature="$signature-${OMIT:-}"
  if [[ -f public/$REGION/manifest.json && -f .cache/$REGION.done && $(cat ".cache/$REGION.done") == "$signature" ]]; then
    continue
  fi
  echo "start $REGION $(date -u +%T)"
  REGISTER=0 python scripts/project.py
  echo "projected $REGION $(date -u +%T)"
  node_modules/.bin/sdb build
  echo "$signature" >".cache/$REGION.done"
  du -sb "public/$REGION"
  echo "done $REGION $(date -u +%T)"
done
flock -u 9
if [[ -z ${OMIT:-} ]]; then
  bash scripts/register.sh
fi
