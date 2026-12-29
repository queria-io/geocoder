#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/build.py "${1:?Pass a reviewed partition directory}"
node_modules/.bin/sdb build
