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
cp "$base"/bench/gaps/*.sql models/
{ echo "{{ config(materialized='table') }}"; cat "$base/models/streets.sql"; } >models/streets.sql
sed 's/threads: 2/threads: 1/' "$base/profiles.yml" >profiles.yml
export REGION=$state HOLDOUT=gap DBT_SEND_ANONYMOUS_USAGE_STATS=false
unset ROAD_CODES LOCAL_SITES FL_PARCELS OMIT_POINTS TIGER_NAMES POINT_SUPPORT RURAL_COUNTIES OUTPUT_REGION BUILD_BANDS
python scripts/region.py "$state"
dbt run --profiles-dir . --no-partial-parse --select streets intervals entries
REGION=R$state node_modules/.bin/sdb build
mkdir -p "$base/public/withheld/gaps"
mv -T "public/withheld/R$state" "$base/public/withheld/gaps/R$state"
