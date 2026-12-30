from pathlib import Path
import roads
import duckdb, os, sys

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
db.execute("set preserve_insertion_order=false")
regions = sys.argv[1:] or ["bru", "wal", "vlg"]
db.read_parquet(
    [str(Path(os.environ["BE_DATA"]) / (r + ".parquet")) for r in regions]
).create_view("raw")
db.read_parquet(
    [
        str(Path(os.environ["BE_DATA"]) / f"postal-BE-{r.upper()}.parquet")
        for r in regions
    ]
).create_view("postal")
sql = Path("models/entries.sql").read_text()
if os.getenv("VERVIERS_DATA") and "wal" in regions:
    db.read_parquet(
        str(Path(os.environ["VERVIERS_DATA"]) / "adresses.parquet")
    ).create_view("verviers")
    db.execute(Path("models/verviers.sql").read_text())
    print(
        "Municipal additions",
        db.execute("select count(*) from additions").fetchone()[0],
    )
    sql = sql.replace(
        "-- Supplemental sites", "insert into points by name select * from additions;"
    )

roads.build(db)
db.execute(sql)
print(
    db.execute(
        "select left(k,1),count(*),max(strlen(v)) from '.cache/entries.parquet' group by all"
    ).fetchall()
)
