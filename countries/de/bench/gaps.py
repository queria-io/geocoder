"""Distinguish missing street keys and number keys in the register test."""

import json
from collections import Counter, defaultdict
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 1, "memory_limit": "1GB"})
# Read the actual search keys. These controls carry neither truth positions nor operators.
sql = Path("models/entries.sql").read_text()
db.execute(sql.split("create table places")[0])
db.execute("""create table queries as
select split_part(split_part(filename,'charge-',2),'.',1) panel,
 'h:'||norm(municipality)||':'||regexp_replace(norm(street),'str$','strasse')||':' prefix_key,
 lower(number) house
from read_json_auto('.cache/charge-*.json',filename=true,format='array')
where panel in ('NW','HE','NI','TH','RP','SN','HH','MV')""")
keys = defaultdict(set)
for (
    street,
    number,
) in db.sql("""select distinct substring(k,1,length(k)-length(split_part(k,':',4))) sk,
 split_part(k,':',4) hn from '.cache/entries.parquet'
 where starts_with(k,'h:') and sk in (select prefix_key from queries)""").fetchall():
    keys[street].add(number)
totals = defaultdict(Counter)
for panel, street, house in db.sql("select * from queries order by panel").fetchall():
    reason = (
        "noStreet"
        if street not in keys
        else "key"
        if house in keys[street]
        else "otherNumber"
    )
    totals[panel][reason] += 1
print(json.dumps(totals, indent=2))
