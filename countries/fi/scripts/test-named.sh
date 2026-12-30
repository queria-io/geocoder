#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python - <<'PY' | node_modules/.bin/tsx bench/named.ts
import duckdb,json
db=duckdb.connect(config={"memory_limit":"1GB","threads":2})
for (k,) in db.sql("""select distinct k from '.cache/directories/entries.parquet'
                    order by k""").fetchall():
    print(json.dumps([k,None]))
for row in db.sql("""select 'p:'||postinumeroalue, to_json([fid,nimi,namn])::varchar
                     from '.cache/paavo.parquet' order by postinumeroalue""").fetchall():
    print(json.dumps(row))
for row in db.sql("""select k,v from '.cache/directories/supplement.parquet'
                     where starts_with(k,'n:') order by k""").fetchall():
    print(json.dumps(row))
PY
