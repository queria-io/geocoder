#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/prepare.py
python scripts/entries.py
node_modules/.bin/sdb build
REVERSE=1 python scripts/entries.py
REVERSE=1 node_modules/.bin/sdb build
LOCALITY=1 python scripts/entries.py
SUPPORT=1 python scripts/entries.py
LOCALITY=1 node_modules/.bin/sdb build
python scripts/ine.py
INE=1 node_modules/.bin/sdb build
