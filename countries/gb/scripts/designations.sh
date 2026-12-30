#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/listings.py
node scripts/keys.mjs < .cache/designations/numbered.jsonl > .cache/designations/labels.jsonl
python scripts/locality.py
python scripts/identifiers.py
python - <<'PY'
import duckdb
db=duckdb.connect(config={'memory_limit':'1500MB','threads':1})
db.execute("""create table points as
  select k, country, ref::varchar as reference, title, locality, latitude, longitude, alias
  from read_json_auto('.cache/designations/keys.jsonl',sample_size=-1)
""")
counts=db.execute("select country,count(*),count(distinct reference) from points group by 1 order by 1").fetchall()
print(counts)
expected={'England':74549,'Scotland':18030,'Wales':2618,'Northern Ireland':3133}
if {c:n for c,n,_ in counts}!=expected or any(n!=distinct for _,n,distinct in counts):
    raise ValueError('Incomplete or repeated designation records')
if db.execute("select count(distinct(k,locality)) from points where starts_with(reference,'LLPG/')").fetchone()[0]!=38082:
    raise ValueError('Copeland primary address count changed')
print(db.execute("select count(distinct k),max(n) from (select k,count(*) n from points group by k)").fetchall())
db.execute("copy (select * exclude(alias) from points order by k,country,reference) to '.cache/premises.parquet' (format parquet, compression zstd)")
db.execute("""create table labels as
  select alias as k, country, reference, title, locality, latitude, longitude
  from points where alias is not null""")
n,distinct=db.execute("select count(*),count(distinct k) from labels").fetchone()
if not n or distinct!=n: raise ValueError("Ambiguous building names")
print("Additional unique names",n)
db.execute("""copy (select * exclude(alias) from points union all from labels order by k,country,reference)
              to '.cache/premises-index.parquet' (format parquet, compression zstd)""")
PY
