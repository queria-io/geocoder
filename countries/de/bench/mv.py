"""No state hint. Keep all address strings and row IDs in ignored files."""

import hashlib
import json
from pathlib import Path

import duckdb

cache = Path(".cache")
d = duckdb.connect(config={"memory_limit": "1GB", "threads": 1})
d.execute(Path("models/entries.sql").read_text().split("create macro cell")[0])
d.execute(
    """create view points as select oid,municipality,locality,ags,gmk,street,house from '.cache/MV-admin.parquet' where ags is not null"""
)
targets = [
    x[2] for x in json.loads((cache / "scope.json").read_text()) if x[0] == "focus"
]
assert len(targets) == 32
focus = d.execute(
    "select * from points where oid in (select unnest(?)) order by oid", [targets]
).fetchall()
control = d.sql("""select * from points where norm(municipality)<>norm(locality) and locality<>'Neuendorf'
qualify row_number() over(partition by gmk order by md5('mv1:'||oid),oid)=1
order by md5('gmk1:'||gmk),gmk limit 1000""").fetchall()
cases = []
for name, rows in [("focus", focus), ("control", control)]:
    for oid, town, locality, ags, gmk, s, n in rows:
        for mode, place in [
            ("district", locality),
            ("town", town),
            ("both", town + " OT " + locality),
        ]:
            cases.append([name + "-" + mode, "MV:" + oid, ags, gmk, place, "", s, n])
        cases.append(
            [
                name + "-invalid",
                None,
                None,
                None,
                town + " OT " + locality + "xyz",
                "",
                s,
                n,
            ]
        )
for _, city, z, s, n in json.loads((cache / "registry-mv.json").read_text()):
    for group, code in [("registry", z), ("registry-nozip", "")]:
        cases.append([group, None, None, None, city, code, s, n])
out = cache / "mv-cases.json"
out.write_text(json.dumps(cases))
print(len(cases), hashlib.sha256(out.read_bytes()).hexdigest())
