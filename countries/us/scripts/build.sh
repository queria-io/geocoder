#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/inputs.py --places "$@"
bash scripts/addresses.sh
if (($#)); then python scripts/roads.py "$@"; else python scripts/roads.py all; fi
python scripts/national.py
bash scripts/lexicon.sh
python scripts/save_index.py LX
bash scripts/grid.sh
python scripts/save_index.py GX
bash scripts/geo.sh
python scripts/save_index.py geo
bash scripts/suggest.sh
python scripts/save_index.py suggest
if (($# == 0)) && [[ -n ${R2_ENDPOINT:-} ]]; then python scripts/audit.py; fi
