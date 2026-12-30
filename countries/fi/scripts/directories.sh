#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .cache
exec 9>.cache/build.lock
flock -n 9
python scripts/directories.py
FI_DIRECTORIES=1 node_modules/.bin/sdb build
