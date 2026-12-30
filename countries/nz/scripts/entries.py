import sys, json, os, duckdb, shutil
from pathlib import Path

if shutil.disk_usage(".").free < 9_000_000_000:
    raise OSError("Disk reserve")
db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
db.read_parquet(sys.argv[1]).create_view("register")
where = (
    "where territorial_authority in ('South Taranaki District','Chatham Islands Territory')"
    if os.getenv("PILOT") == "1"
    else ""
)
db.execute("create view snapshot as select * from register " + where)
n, ids, rev, versions = db.execute(
    "select count(*),count(distinct address_id),min(source_revision),count(distinct source_revision) from snapshot"
).fetchone()
if not n or n != ids or versions != 1:
    raise ValueError("Mixed revisions or IDs")
db.execute(Path("models/entries.sql").read_text())
count = db.execute("select count(*) from sites").fetchone()[0]
if not count:
    raise ValueError("No current records")
print(count, flush=True)
Path("src/revision.json").write_text(json.dumps(dict(version=rev, count=count)))
