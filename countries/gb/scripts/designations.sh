#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/listings.py
node scripts/keys.mjs < .cache/designations/numbered.jsonl > .cache/designations/keys.jsonl
python - <<'PY'
import duckdb
db=duckdb.connect(config={'memory_limit':'1500MB','threads':1})
db.execute("""create table points as
  select k, country, ref::varchar as reference, title, locality, latitude, longitude
  from read_json_auto('.cache/designations/keys.jsonl',sample_size=-1)
""")
counts=db.execute("select country,count(*),count(distinct reference) from points group by 1 order by 1").fetchall()
print(counts)
if len(counts)!=4 or any(n!=distinct for _,n,distinct in counts):
    raise ValueError('Incomplete or repeated designation records')
print(db.execute("select count(distinct k),max(n) from (select k,count(*) n from points group by k)").fetchall())
db.execute("copy (from points order by k,country,reference) to '.cache/premises.parquet' (format parquet, compression zstd)")
PY
