#!/usr/bin/env bash
# Isolate the supplementary catalog from the default build and its receipts.
set -euo pipefail
cd "$(dirname "$0")/.."
export HOLDOUT=trial POSTAL_TRIAL=1 OUTPUT_REGION=postal/US
bash scripts/index.sh US
