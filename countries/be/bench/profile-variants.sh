#!/usr/bin/env bash
# Run from countries/be after building the index and development panel.
set -euo pipefail
root=$PWD
control=$(mktemp -d "$root/.cache/profile-control.XXXXXXXX")
trap 'rm -rf -- "$control"' EXIT
git archive "${1:-949fd42}" src bench/smoke.mjs | tar -x -C "$control"
cp bench/local.mjs "$control/bench/"
ln -s "$root/node_modules" "$control/node_modules"
ln -s "$root/public" "$control/public"
node -e 'console.log(JSON.stringify(require("./.cache/variants-dev.json").filter((r,i)=>i%23===0).slice(0,500)))' >"$control/sample.json"
export PROFILE="$control/sample.json" SINGLES=100 BATCHES=20
(cd "$control" && node bench/local.mjs be 0) >.cache/old-perf.json
node bench/local.mjs be 0 >.cache/new-perf.json
BATCHES=1 node bench/local.mjs be 100 >.cache/delayed-perf.json
