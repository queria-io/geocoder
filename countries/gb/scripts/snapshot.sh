#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .cache
exec 9>.cache/build.lock
flock -n 9
projection=$(python scripts/open_geo.py "$@")
bash scripts/build.sh "$projection"
