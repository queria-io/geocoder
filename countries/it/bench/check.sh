#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
node_modules/.bin/tsc
node_modules/.bin/tsx --test bench/match.test.ts
node bench/local.mjs it 0
