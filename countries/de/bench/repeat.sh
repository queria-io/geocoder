#!/usr/bin/env bash
# Store only aggregate reports in the caller's output directory.
set -euo pipefail
output=${1:?Supply an empty output directory}
mkdir -p "$output"
tsx=node_modules/.bin/tsx
python bench/sample.py > "$output/controls.txt"
python bench/regional.py >> "$output/controls.txt"
python bench/saarland.py > "$output/independent.txt"
python bench/draw.py sl-dev sl-check >> "$output/independent.txt"
python bench/reserve.py >> "$output/independent.txt"
python bench/extension.py >> "$output/independent.txt"
python bench/extension.py --confirm >> "$output/independent.txt"
"$tsx" bench/national.ts > "$output/postal.json"
for panel in sl-extension sl-check-paired sl-reserve sl-confirm; do
    "$tsx" bench/score.ts "$panel" > "$output/$panel-strict.json"
    AREA=1 "$tsx" bench/score.ts "$panel" > "$output/$panel-area.json"
    AREA=1 "$tsx" bench/score.ts "$panel" nozip > "$output/$panel-nozip.json"
    if [ "${LOCAL_NOMINATIM:-}" = 1 ]; then
        COMPARE=nominatim "$tsx" bench/score.ts "$panel" > "$output/$panel-nominatim.json"
    fi
done
for state in NW NI HE RP MV HH SN TH BY; do
    "$tsx" bench/score.ts "$state-control" > "$output/$state-control.json"
done
if [ -n "${REGISTER_CSV:-}" ]; then
    python bench/charging.py "$REGISTER_CSV" > "$output/charging.txt"
    python bench/gaps.py > "$output/register-gaps.json"
    "$tsx" bench/coverage.ts NW NI HE RP MV HH SN TH central > "$output/charging.json"
fi
for mode in plain abbr; do
    AREA=1 "$tsx" bench/score.ts sl-short "$mode" > "$output/sl-short-$mode.json"
    if [ "${LOCAL_NOMINATIM:-}" = 1 ]; then
        COMPARE=nominatim "$tsx" bench/score.ts sl-short "$mode" > "$output/sl-short-$mode-nominatim.json"
    fi
done
if [ "${LOCAL_NOMINATIM:-}" = 1 ]; then
    COMPARE=nominatim "$tsx" bench/score.ts sl-confirm nozip > "$output/sl-confirm-nominatim-nozip.json"
fi
for sample in dev check bb; do
    "$tsx" bench/score.ts "$sample" plain 500 > "$output/$sample-control.json"
done
python bench/abstain.py > "$output/abstention.json"
