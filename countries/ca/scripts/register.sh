#!/usr/bin/env bash
# Add the register to an existing regional build without rewriting its base.
set -euo pipefail
cd "$(dirname "$0")/.."
export STATCAN_GEO="${STATCAN_GEO:-$PWD/.cache/data}"
mkdir -p .cache public
exec 9>.cache/build.lock
flock 9
if [[ ${STAGED:-0} != 1 ]]; then
  python "${STATCAN_REPO:-../../../dataset-statcan}/pipelines/nar.py" "$STATCAN_GEO"
fi
for REGION in ${REGIONS:-NU NT YT PE NL MB SK NB NS BC QC AB ON}; do
  export REGION
  [[ $REGION =~ ^[A-Z]{2}$ && -f public/$REGION/manifest.json ]]
  (( $(df -Pk . | awk 'NR==2 {print $4}') > 8500000 ))
  files=(scripts/project.py models/entries.sql models/nar.sql src/forms.json sdb.config.ts package-lock.json "$STATCAN_GEO/nar/$REGION.ok")
  signature=$(cat "${files[@]}" | sha256sum)
  name=NAR-$REGION
  if [[ -f public/$name/manifest.json && -f .cache/$name.done && $(cat ".cache/$name.done") == "$signature" ]]; then
    continue
  fi
  echo "start $name $(date -u +%T)"
  REGISTER=1 python scripts/project.py
  echo "projected $name $(date -u +%T)"
  REGION="$name" node_modules/.bin/sdb build
  echo "$signature" >".cache/$name.done"
  du -sb "public/$name"
  echo "done $name $(date -u +%T)"
done
