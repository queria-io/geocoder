#!/usr/bin/env bash
# Build a separate, non-compact SDB profile without touching the deployed indexes.
set -euo pipefail
boundary=$(realpath "${1:?Supply the TIGER/Line 2026 Wisconsin COUSUB archive}")
shift
cd "$(dirname "$0")/../.."
base=$PWD
tmp=$(mktemp -d)
trap 'python -c "import shutil,sys;shutil.rmtree(sys.argv[1])" "$tmp"' EXIT
dest=${TOWN_OUTPUT:-"$base/public/withheld/towns"}
for region in GX RWI WI; do
  mkdir -p "$tmp/$region/.cache"
  cd "$tmp/$region"
  ln -s "$base"/{macros,node_modules,dbt_project.yml,profiles.yml,sdb.config.ts,package.json} .
  cp -R "$base"/{src,models} .
  cp "$base/bench/towns/entries.sql" models/
  ln -s "$base"/.cache/{grid,states.csv,points} .cache/
  args=()
  if [[ $region == GX ]]; then
    args=(--grid)
  else
    python - "$base" "$region" <<'PY'
import json,sys,duckdb
from pathlib import Path
cache=Path(sys.argv[1])/'.cache'
roads=json.loads((cache/'receipt'/(sys.argv[2]+'.json')).read_bytes())['roads']
db=duckdb.connect(config={'threads':2,'memory_limit':'2GB'})
db.execute("copy (select * from read_parquet(?)) to '.cache/roads.parquet' (format parquet)",
           [[str(cache/'roads'/(c+'.parquet')) for c in roads]])
db.execute("copy (select * exclude(st) from '.cache/points/st=WI/*.parquet' where ?) to '.cache/points.parquet' (format parquet)",[sys.argv[2]=='WI'])
PY
  fi
  python "$base/bench/towns/prepare.py" "$boundary" "$@" "${args[@]}"
  export REGION=$region HOLDOUT=town GRID_SUFFIX_TRIAL=1 DBT_SEND_ANONYMOUS_USAGE_STATS=false
  dbt run --profiles-dir . --no-partial-parse --select +entries
  if [[ $region == GX ]]; then
    if [[ ${GRID_SUPPLEMENT:-off} != off ]]; then
      (cd "$base" && PYTHONPATH="$base/scripts" python bench/towns/supplement.py "$GRID_SUPPLEMENT" \
        "$tmp/GX/.cache/entries.parquet" "$tmp/GX/.cache/grid.parquet" "$@")
    else
      mv .cache/entries.parquet .cache/grid.parquet
    fi
  fi
  node_modules/.bin/sdb build
  mkdir -p "$dest"
  test ! -e "$dest/$region"
  mv "public/withheld/$region" "$dest/"
done
