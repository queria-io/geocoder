#!/usr/bin/env bash
# Run in a dedicated trial directory with roads staged and no NAD inputs.
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/footprint.py
python scripts/wigaps.py
export WI_GAPS=1 WI_EDGES=1
export HOLDOUT=sites ROAD_CODES=55031,55037,55053,55081 LOCAL_SITES=wi12-55031,wi12-55037,wi12-55053,wi12-55081
WI_FOOTPRINTS=group bash scripts/index.sh WI
