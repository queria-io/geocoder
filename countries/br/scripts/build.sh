#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/postal.py
python scripts/roads.py
python scripts/index.py "$@"
../../worker/node_modules/.bin/sdb build
python scripts/points.py "$@"
python scripts/streets/build.py
python scripts/districts/build.py
