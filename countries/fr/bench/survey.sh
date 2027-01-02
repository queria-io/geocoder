#!/usr/bin/env bash
# Work in a separate project directory with the legacy snapshot.
set -euo pipefail
cd "$(dirname "$0")/.."
driver="$PWD/bench/score.ts"
python bench/survey_sources.py
python bench/lidar_plots.py
python bench/lidar.py "${1:-55}"
python bench/early.py
cd .cache/early
OUTPUT=../lidar/reference.json PANEL_SIZE=99999 python ../../bench/compare.py 69 ../lidar/dev.json
node_modules/.bin/tsx "$driver" ../lidar/reference.json external 99999 > ../lidar/reference-metrics.json
OUT=../lidar/early.json node_modules/.bin/tsx "$driver" ../lidar/dev.json run 99999 >../lidar/early-metrics.json
