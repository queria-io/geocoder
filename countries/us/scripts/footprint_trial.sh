#!/usr/bin/env bash
# Run in a dedicated trial directory with roads staged and no NAD inputs.
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/footprint.py
export HOLDOUT=sites ROAD_CODES=55037,55053,55081 LOCAL_SITES=wi12-55037,wi12-55053,wi12-55081
WI_FOOTPRINTS=group bash scripts/index.sh WI
