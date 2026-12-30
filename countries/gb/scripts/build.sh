#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/build.py "${1:?Pass a reviewed partition directory}"
bash scripts/designations.sh
python scripts/streets.py
python scripts/registers.py
python scripts/grid.py
python scripts/planning.py
python scripts/housing.py
python scripts/estates.py
node_modules/.bin/sdb build
