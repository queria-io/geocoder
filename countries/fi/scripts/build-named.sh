#!/usr/bin/env bash
# Run the national and supplementary pipelines sequentially with separate locks.
set -euo pipefail
cd "$(dirname "$0")/.."
RYHTI_DIRECT=1 FI_DIRECTORIES=0 PILOT=0 BUILDINGS=0 bash scripts/build.sh
FI_NAMED=1 bash scripts/directories.sh
