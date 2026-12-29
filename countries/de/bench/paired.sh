#!/usr/bin/env bash
set -euo pipefail
panel=${1:?sl-dev or sl-check}-paired
python bench/postal.py "$panel"
for opt in 'COMPARE=postal' 'AREA=1' 'COMPARE=nominatim'; do
  env "$opt" node_modules/.bin/tsx bench/score.ts "$panel"
done
