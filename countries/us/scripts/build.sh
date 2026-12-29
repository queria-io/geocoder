#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/inputs.py --places "$@"
if [[ ! -f .cache/complete ]]; then
 python scripts/nad.py --stream | python scripts/nad.py
 python scripts/coverage.py
 python scripts/prepare.py --partition
 touch .cache/complete
fi
if (($#)); then python scripts/roads.py "$@"; else python scripts/roads.py all; fi
bash scripts/index.sh US
for state in $(tail -n +2 .cache/states.csv | cut -d, -f2 | tr -d '\r'); do
 bash scripts/index.sh "$state"
done
