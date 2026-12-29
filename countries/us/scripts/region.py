"""Select regional inputs and normalize distinct names once per build."""

import os
import sys

import duckdb
from download import root, states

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
if os.getenv("RURAL_COUNTIES") and os.getenv("OAKLAND_PARCELS") == "1":
    if st != "MI" or "26125" not in os.environ["RURAL_COUNTIES"].split(","):
        raise ValueError("Oakland parcels require a Michigan pilot including county 26125")
    points.append(root / "oakland.parquet")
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

if os.getenv("RURAL_COUNTIES"):
    import hashlib
    import json

    paths = []
    for c in sorted(set(os.environ["RURAL_COUNTIES"].split(","))):
        road = root / "roads" / (c + ".parquet")
        if road not in files:
            raise ValueError("Rural county missing from regional roads")
        path = root / "rural" / (c + ".parquet")
        receipt = json.loads(path.with_suffix(".json").read_text())
        for key, source in [("sha256", path), ("roads", road)]:
            if hashlib.sha256(source.read_bytes()).hexdigest() != receipt[key]:
                raise ValueError("Rural snapshot mismatch")
        paths.append(str(path))
    db.read_parquet(paths).write_parquet(".cache/dwellings.parquet")
