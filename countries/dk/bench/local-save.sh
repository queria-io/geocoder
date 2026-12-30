#!/bin/bash
# Match the municipality scope of the Aarhus Addok instance.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
out=$root/.cache/save-local
mkdir -p "$out"/{.cache,src,models}
ln -sfn "$root/node_modules" "$out/node_modules"
for f in addresses.parquet municipalities.parquet save-check.json;do
 ln -sfn "$root/.cache/$f" "$out/.cache/$f"
done
sed "s/('0101','0825')/('0751')/" models/entries.sql >"$out/models/entries.sql"
cp sdb.config.ts "$out/"
cd "$out"
PILOT=1 python "$root/scripts/index.py"
node_modules/.bin/sdb build
node_modules/.bin/tsx "$root/bench/run.ts" save-check
