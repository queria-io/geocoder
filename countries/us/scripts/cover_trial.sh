#!/usr/bin/env bash
# Requires the normal Florida inputs, GDAL, NumPy and SciPy.
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/cover_crop.py
codes=$(python scripts/pto.py pinned)
FL_COVER=12121 FL_CITY_HINTS=1 FL_PARCELS="$codes" HOLDOUT=parcel bash scripts/index.sh FL
