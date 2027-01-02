#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/project.py
python scripts/audit.py
python scripts/entries.py
node_modules/.bin/sdb build
