#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .cache
exec 9>.cache/build.lock
flock 9
python scripts/sources.py
python scripts/data.py
python scripts/entries.py
node_modules/.bin/sdb build
