"""Build no-postcode collision controls after evidence.py. Never publish query rows."""

import hashlib
import json
from pathlib import Path

import duckdb

cache = Path(".cache")
db = duckdb.connect(config={"threads": 2, "memory_limit": "1GB"})
db.execute(Path("models/entries.sql").read_text().split("create macro cell")[0])
rows = db.sql("""
with addresses as (
 select * from '.cache/collisions.parquet'
 where norm(city)=split_part(k,':',2)
 and split_part(k,':',2)<>'neuendorf'
), picked as (
 select k from addresses group by k having count(distinct st)>1
 order by md5('scope1:'||k),k limit 1000
)
select st,oid,city,street,n from addresses semi join picked using(k) order by all
""").fetchall()
cases = [["other", *r] for r in rows]
first = json.loads((cache / "evidence-expanded.ids").read_text())
for i, (kind, oid, c, z, s, n) in enumerate(
    json.loads((cache / "evidence.json").read_text())
):
    if kind == "tie" and c == "Neuendorf" and oid.startswith("MV:") and not z:
        cases.append(
            ["retained" if first[i] == oid else "focus", "MV", oid[3:], c, s, n]
        )
out = cache / "scope.json"
out.write_text(json.dumps(cases))
print(len(rows), len(cases) - len(rows), hashlib.sha256(out.read_bytes()).hexdigest())
