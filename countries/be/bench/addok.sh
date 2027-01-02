#!/usr/bin/env bash
set -euo pipefail
: "${ADDOK_ENV:?Point to a virtualenv containing Addok and redis-server}"
panel=${1:-.cache/dev.json}
mode=${2:-}
if [[ -n "$mode" && "$mode" != --postal ]]; then exit 2; fi
python bench/export_addok.py "${@:2}" >.cache/addok.ndjson
export PATH="$ADDOK_ENV/bin:$PATH" ADDOK_BATCH_WORKERS=2
export REDIS_SOCKET="$PWD/.cache/addok-$$.sock"
redis-server --port 0 --unixsocket "$REDIS_SOCKET" --unixsocketperm 700 --save "" --appendonly no --dir "$PWD/.cache" >.cache/redis.log &
pid=$!
trap 'kill "$pid" || true' EXIT
sleep 1
addok batch .cache/addok.ndjson >.cache/import.log 2>&1
addok ngrams >.cache/ngrams.log 2>&1
python bench/query_addok.py "$panel" >.cache/predictions.ndjson
node bench/addok.mjs "$panel" .cache/predictions.ndjson >.cache/default.json
python bench/query_addok.py "$panel" --number-first >.cache/adapter.ndjson
node bench/addok.mjs "$panel" .cache/adapter.ndjson >.cache/adapted.json
