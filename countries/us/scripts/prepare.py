"""Partition the projected national snapshot and create a shared Gazetteer."""

import zipfile, sys, csv
import duckdb
from download import root, states
from storage import connect, save

db = duckdb.connect(
    config={"memory_limit": "4GB", "threads": 2, "preserve_insertion_order": False}
)
codes = {**states(), "78": "VI", "66": "GU", "69": "MP"}
with open(root / "states.csv", "w") as f:
    w = csv.writer(f)
    w.writerow(["state_code", "st"])
    w.writerows(codes.items())
for name in ("gaz", "zcta", "subdivisions"):
    with zipfile.ZipFile(root / (name + ".zip")) as z:
        (root / (name + ".txt")).write_bytes(z.read(z.namelist()[0]))
if "--partition" in sys.argv:
    db.execute("""copy (select * from '.cache/nad/*.parquet' where st in
       (select st from read_csv('.cache/states.csv',all_varchar=true)) and lat between -90 and 90
       and lng between -180 and 180 and house is not null and street is not null)
       to '.cache/points' (format parquet,partition_by(st),compression zstd,overwrite_or_ignore)""")
    client = connect()
    if client:
        try:
            for p in sorted((root / "points").glob("st=*/*.parquet")):
                save(client, p, "nad/r24/" + p.parent.name + "/" + p.name)
                print(p.parent.name, flush=True)
            save(client, root / "TXT.zip.json", "nad/r24/source.json")
        except Exception as exc:
            sys.exit(type(exc).__name__)
