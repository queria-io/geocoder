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
if [[ ${2:-variants} == unlocated ]]; then
  node -e 'console.log(JSON.stringify(require("./.cache/unlocated.json").filter((r,i)=>i%181===0 && r.address).slice(0,500)))' >"$control/sample.json"
elif [[ ${2:-variants} == letter ]]; then
  node -e 'console.log(JSON.stringify(require("./.cache/unlocated.json").filter(r=>r.address && /^[1-9]\d{0,5} ?[a-z]$/i.test(r.house_number)).filter((r,i)=>i%69===0).slice(0,500)))' >"$control/sample.json"
elif [[ ${2:-variants} == variants ]]; then
  node -e 'console.log(JSON.stringify(require("./.cache/variants-dev.json").filter((r,i)=>i%23===0).slice(0,500)))' >"$control/sample.json"
else
  echo "Unknown profile sample" >&2
  exit 2
fi
export PROFILE="$control/sample.json" SINGLES=100 BATCHES=20
# Reverse the run order between rounds to check batch timing variability.
if [[ ${3:-} == repeat ]]; then
  export SINGLES=5
  for i in 1 2 3; do
    versions=(new old)
    if [[ "$i" == 2 ]]; then versions=(old new); fi
    for version in "${versions[@]}"; do
      dir="$root"
      if [[ "$version" == old ]]; then dir="$control"; fi
      (cd "$dir" && node bench/local.mjs be 0) >".cache/repeat-$version-$i.json"
    done
  done
  exit 0
fi
(cd "$control" && node bench/local.mjs be 0) >.cache/old-perf.json
node bench/local.mjs be 0 >.cache/new-perf.json
BATCHES=1 node bench/local.mjs be 100 >.cache/delayed-perf.json
