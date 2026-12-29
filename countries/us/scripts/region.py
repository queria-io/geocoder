"""Select regional inputs and normalize distinct names once per build."""

import sys, os
import duckdb
from download import states, root

st = sys.argv[1]
code = {v: k for k, v in {**states(), "78": "VI", "66": "GU", "69": "MP"}.items()}[st]
db = duckdb.connect(config={"memory_limit": "3GB", "threads": 2})
files = list((root / "roads").glob(code + "???.parquet"))
if "ROAD_CODES" in os.environ:
    files = [
        root / "roads" / (c + ".parquet")
        for c in os.environ["ROAD_CODES"].split(",")
        if c and c.startswith(code)
    ]
points = list((root / "points" / ("st=" + st)).glob("*.parquet"))
if st == "CA" and (root / "la.parquet").exists():
    points.append(root / "la.parquet")
if os.getenv("HOLDOUT") == st or os.getenv("OMIT_POINTS"):
    points = []
for table, paths, schema in [
    (
        "points",
        points,
        "id house street county city postal urb zip lat lng placement provider lifecycle",
    ),
    ("roads", files, "geoid id street zip a b parity line"),
]:
    if paths:
        db.read_parquet([str(x) for x in paths], hive_partitioning=False).create_view(
            table
        )
    else:
        db.execute(
            "create view "
            + table
            + " as select "
            + ",".join("null::varchar as " + col for col in schema.split())
            + " where false"
        )
    db.execute(f"copy {table} to '.cache/{table}.parquet' (format parquet)")
print(st, len(points), len(files))
