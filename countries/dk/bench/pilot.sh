#!/bin/bash
# Rebuild in isolation so the national manifest remains untouched.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
for omit in "" 0825;do
 out="$root/.cache/pilot-$omit"
 mkdir -p "$out"/{.cache,src}
 ln -sfn "$root/node_modules" "$out/node_modules"
 for f in addresses.parquet municipalities.parquet dev.json;do
   ln -sfn "$root/.cache/$f" "$out/.cache/$f"
 done
 ln -sfn "$root/models" "$out/models"
 cp sdb.config.ts "$out/"
 (
  cd "$out"
  PILOT=1 OMIT="$omit" python "$root/scripts/index.py"
  node_modules/.bin/sdb build
  PILOT=1 ONLY="$omit" node_modules/.bin/tsx "$root/bench/run.ts"
 )
done
