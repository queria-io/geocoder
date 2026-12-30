from pathlib import Path
import duckdb, os, sys

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
db.execute("set preserve_insertion_order=false")
regions = sys.argv[1:] or ["bru", "wal", "vlg"]
db.read_parquet(
    [str(Path(os.environ["BE_DATA"]) / (r + ".parquet")) for r in regions]
).create_view("raw")
db.execute(Path("models/entries.sql").read_text())
print(
    db.execute(
        "select left(k,1),count(*),max(strlen(v)) from '.cache/entries.parquet' group by all"
    ).fetchall()
)
