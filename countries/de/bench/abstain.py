"""Measure abstention cost on local indexed controls. Output counts only."""

import json
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 1, "memory_limit": "512MB"})
db.execute(Path("models/entries.sql").read_text().split("create table places")[0])
db.execute("""create view places as
 select norm(locality) city,state from '.cache/DE.parquet' where state is not null""")
results = []
for sample in ["check", "dev", "bb"] + [
    s + "-control" for s in ["NW", "NI", "HE", "RP", "MV", "HH", "SN", "TH"]
]:
    path = Path(".cache") / sample
    rows = json.loads(path.with_suffix(".json").read_text())[:500]
    ids = json.loads(Path(str(path) + "-plain.ids").read_text())
    if len(ids) != len(rows):
        raise ValueError("Run plain controls for 500 rows first")
    db.execute(
        "create or replace table replies(city varchar, actual varchar, expected varchar)"
    )
    pending = [
        (r["municipality"], hit, r["state"] + ":" + r["oid"])
        for r, hit in zip(rows, ids, strict=True)
        if hit and not r.get("plz")
    ]
    if pending:
        db.executemany("insert into replies values (?, ?, ?)", pending)
    count, good, wrong = db.sql(r"""select count(*),countif(actual=expected),
      countif(left(actual,2)<>left(expected,2)) from replies r
      where exists (select 1 from places p where p.state<>left(r.actual,2)
        and p.city=norm(regexp_replace(r.city,
         ',\s*(Stadt|Flecken|Landeshauptstadt|Hansestadt|Klosterflecken|Nordseebad|Inselgemeinde)$','','i')))""").fetchall()[0]
    results.append(
        {
            "panel": sample,
            "warnings": count,
            "correctID": good or 0,
            "wrongState": wrong or 0,
        }
    )
print(json.dumps(results, indent=2))
