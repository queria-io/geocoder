#!/usr/bin/env bash
# Omit one whole region. Keep the national files and client untouched.
set -euo pipefail
root=$PWD
temp=$(mktemp -d "$root/.cache/omission.XXXXXXXX")
cd "$temp"
mkdir -p .cache
ln -s "$root/node_modules" node_modules
cp -r "$root"/{scripts,models,src,bench,sdb.config.ts,package.json} .
python scripts/entries.py bru wal
node_modules/.bin/sdb build
node -e 'console.log(JSON.stringify(require(process.argv[1]).filter(r=>r.region==="BE-VLG")))' "$root/.cache/dev.json" >.cache/dev.json
node bench/run.mjs .cache/dev.json
