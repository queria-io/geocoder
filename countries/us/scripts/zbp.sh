#!/usr/bin/env bash
# Optional national postal evidence for single-side road matches.
set -euo pipefail
cd "$(dirname "$0")/.."
unset POSTAL_TRIAL BUILD_BANDS RURAL_COUNTIES HPMS_TRIAL
python scripts/site_aliases.py
HOLDOUT=trial ZBP_TRIAL=1 OUTPUT_REGION=zbp/US bash scripts/index.sh US
