import sys, duckdb, os, json
from pathlib import Path

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.execute("set variable points = ?", [sys.argv[1]])
db.execute(Path("models/places.sql").read_text())

revision = json.loads(Path("src/revision.json").read_text())
revision.pop("context", None)
if os.getenv("NZ_ROADS") or os.getenv("NZ_LOCALITIES"):
    context = {}
    for table in ("roads", "localities"):
        path = os.environ["NZ_" + table.upper()]
        db.execute("set variable " + table + " = ?", [path])
        versions = db.execute("select distinct source_revision from read_parquet(?)", [path]).fetchall()
        if len(versions) != 1 or not versions[0][0]:
            raise ValueError("Inconsistent context snapshot")
        context[table] = versions[0][0]
    db.execute(Path("models/districts.sql").read_text())
    if manifest := os.getenv("NZ_LOCALITY_SHAPES"):
        from boundaries import resolve
        resolve(db, manifest, context["localities"])
    db.execute(Path("models/context.sql").read_text())
    revision["context"] = context
db.execute("copy hints to '.cache/places.parquet' (format parquet)")
Path("src/revision.json").write_text(json.dumps(revision))
print(db.execute("select left(k,2),count(*) from hints where starts_with(k,'tR') or starts_with(k,'tL') group by all").fetchall())
