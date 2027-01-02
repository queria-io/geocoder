#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
for mode in it jp; do
  for lag in 0 100; do
    PROFILE=.cache/matching.json SINGLES=50 node bench/local.mjs "$mode" "$lag" > ".cache/$mode-$lag.json"
  done
done
python bench/perf.py .cache/{it,jp}-{0,100}.json
