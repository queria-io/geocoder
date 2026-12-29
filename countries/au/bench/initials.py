"""Make a private spelling stress test. Coordinates and IDs share the index source."""
import json
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "1GB"})
# Sample by PID, not by success. Keep the street word that follows the initial.
rows = db.execute("""
with candidates as (
  select v::json j from read_parquet('.cache/entries.parquet')
  where starts_with(k,'P:') and regexp_matches(k,'^P:[0-9]+ (SAINT|MOUNT) ')
), samples as (
  select j->>0 as id, j->>1 as region, j->>6 as label,
         (j->>3)::double as lat, (j->>4)::double as lon,
         split_part(j->>6,' ',2) as kind
  from candidates
  where regexp_matches(j->>6,'^[0-9]+ (SAINT|MOUNT) [A-Z]+ .+ [0-9]{4}$')
)
select * from samples
qualify row_number() over (partition by region,kind order by md5(id),id) <= 100
order by region,kind,id
""").fetchall()
samples = []
for pid, region, label, lat, lon, word in rows:
    short = {"SAINT":"ST", "MOUNT":"MT"}[word]
    samples.append(dict(id=pid, region=region, latitude=lat, longitude=lon,
                        suite="spelling", kind=word, source="G-NAF",
                        input=label.replace(" "+word+" ", " "+short+" ", 1)))
if not samples:
    raise ValueError("No matching streets")
with Path(".cache/initials.json").open("x") as stream:
    json.dump(samples, stream, sort_keys=True)
print(len(rows))
