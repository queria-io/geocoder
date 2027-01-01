#!/usr/bin/env bash
# Build an isolated supplement from already projected regional sources.
set -euo pipefail
cd "$(dirname "$0")/../.."
base=$PWD
state=${1:?Provide a state abbreviation}
[[ $state =~ ^[A-Z]{2}$ ]] || exit 2
tmp=$(mktemp -d)
trap 'python -c "import shutil,sys;shutil.rmtree(sys.argv[1])" "$tmp"' EXIT
cd "$tmp"
mkdir .cache src models
ln -s "$base"/.cache/{roads,points,gaz.zip} .cache/
ln -s "$base"/{scripts,node_modules,dbt_project.yml,sdb.config.ts,macros} .
ln -s "$base"/src/aliases.json src/
mode=${2:-entries}
case "$mode" in
  entries) output=gaps ;;
  rooftops) output=rooftops ;;
  sites) output=sites ;;
  *) echo "Expected entries, rooftops or sites" >&2; exit 2 ;;
esac
cp "$base/bench/gaps/intervals.sql" models/
cp "$base/bench/gaps/$mode.sql" models/entries.sql
{ echo "{{ config(materialized='table') }}"; cat "$base/models/streets.sql"; } >models/streets.sql
sed 's/threads: 2/threads: 1/' "$base/profiles.yml" >profiles.yml
export REGION=$state HOLDOUT=gap DBT_SEND_ANONYMOUS_USAGE_STATS=false
unset ROAD_CODES LOCAL_SITES FL_PARCELS OMIT_POINTS TIGER_NAMES POINT_SUPPORT RURAL_COUNTIES OUTPUT_REGION BUILD_BANDS
args=()
if [[ $mode == sites ]]; then
  args=(--vars '{local_intervals: true}')
  # Use only the prepared, held-out snapshot. Do not load the original point set.
  for table in points roads; do
    file="$base/.cache/site-intervals/$state/$table.parquet"
    [[ -f $file ]] || { echo "Missing $table projection for $state" >&2; exit 2; }
    ln -s "$file" ".cache/$table.parquet"
  done
else
  python scripts/region.py "$state"
fi
dbt run --profiles-dir . --no-partial-parse --select streets intervals entries "${args[@]}"
REGION=R$state node_modules/.bin/sdb build
mkdir -p "$base/public/withheld/$output"
mv -T "public/withheld/R$state" "$base/public/withheld/$output/R$state"
