#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
time python scripts/index.py
time node_modules/.bin/sdb build
du -sb public/sdb
