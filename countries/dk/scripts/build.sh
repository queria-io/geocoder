#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/prepare.py
bash scripts/index.sh
