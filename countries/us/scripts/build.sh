#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/inputs.py --places "$@"
python scripts/prepare.py
if [[ ! -f .cache/complete ]]; then
 python scripts/nad.py --stream | python scripts/nad.py
 python scripts/coverage.py
 python scripts/los_angeles.py
 python scripts/prepare.py --partition
 python scripts/checkpoint.py
 touch .cache/complete
 python -c 'from pathlib import Path; Path(".cache/TXT.zip").unlink(missing_ok=True)'
fi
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
