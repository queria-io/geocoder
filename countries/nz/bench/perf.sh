#!/usr/bin/env bash
set -euo pipefail
# Run after the national build. Private samples remain in the working directory.
dir=$(realpath "$1")
node --input-type=module - "$dir" <<'JS'
import fs from "node:fs";
const dir=process.argv[2];
const sample=JSON.parse(fs.readFileSync(dir+"/population.json"));
fs.writeFileSync(dir+"/perf.json",JSON.stringify([sample[0],...sample.slice(0,99)]));
fs.writeFileSync(dir+"/batches.json",JSON.stringify(sample.slice(0,250)));
JS
NODE_PATH=../../worker/node_modules node_modules/.bin/esbuild bench/japan.ts --bundle --platform=browser --format=esm --outfile=.cache/japan.mjs
for delay in 0 100; do
 BATCH=1 node bench/run.mjs "$dir/perf.json" "$dir/nz-$delay.json" workerd "$delay"
 JAPAN=1 INDEX_ROOT=../../worker/test/fixture-index BUNDLE=.cache/japan.mjs BATCH=1 node bench/run.mjs "$dir/perf.json" "$dir/jp-$delay.json" workerd "$delay"
done
BATCH=25 node bench/run.mjs "$dir/batches.json" "$dir/batch.json" workerd 0
