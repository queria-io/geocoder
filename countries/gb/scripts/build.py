"""Compile a reviewed projection into bounded exact lookup groups."""
import hashlib
import json
import os
import shutil
import sys
from pathlib import Path

import duckdb

root = Path(sys.argv[1]).resolve()
receipt = json.loads((root / "receipt.json").read_text())
geo = receipt.get("source") == "Open Postcode Geo"
expected = set(receipt["rows"]) if geo else {Path(m).stem.upper() + ".parquet" for m in receipt["members"]}
if not expected or expected != set(receipt["rows"]) or expected != {p.name for p in root.glob("*.parquet")}:
    raise ValueError("Partition inventory mismatch")
for name in sorted(expected):
    path = root / name
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != path.with_suffix(".sha256").read_text():
            raise ValueError("Partition digest mismatch")
cache = Path(".cache")
cache.mkdir(exist_ok=True)
if shutil.disk_usage(cache).free < 10 * 1024**3:
    raise ValueError("Reserve 5 GiB plus 5 GiB working space")
ram = os.sysconf("SC_PHYS_PAGES") * os.sysconf("SC_PAGE_SIZE")
cap = Path("/sys/fs/cgroup/memory.max")
if cap.exists() and cap.read_text().strip().isdigit():
    ram = min(ram, int(cap.read_text()))
if ram < 4 * 1024**3:
    raise ValueError("At least 4 GiB required for this build configuration")
db = duckdb.connect(config={"memory_limit": "1800MB", "threads": 1,
                            "temp_directory": ".cache/temp", "max_temp_directory_size": "2GB"})
db.read_parquet([str(root / n) for n in sorted(expected)]).create_view("raw_units")
if geo:
    from open_geo import SHA, MEMBER
    if (receipt["sha256"] != SHA or len(expected) != 121 or sum(receipt["rows"].values()) != 2655278
            or receipt["member"] != MEMBER or receipt["release"] != "2026-12-21"):
        raise ValueError("Incomplete Open Postcode Geo snapshot")
    db.execute("""create view units as
        select postcode, latitude, longitude, quality as pqi, country as district,
               archive_sha256, member, record, '2026-12-21' as release
        from raw_units where status='live'""")
    if db.execute("select count(*) from raw_units").fetchone()[0] != 2655278:
        raise ValueError("Invalid raw count")
else:
    db.execute("create view units as select * from raw_units")
eligible = "(1,2,3)" if geo else "(10,20)"

bad = db.execute("""
    select count(*) - count(distinct replace(postcode,' ','')),
           count(*) filter (where archive_sha256 is distinct from ? or release is distinct from ?),
           count(*) from units
""", [receipt["sha256"], receipt["release"]]).fetchone()
if bad != (0, 0, 1749386 if geo else sum(receipt["rows"].values())):
    raise ValueError("Source release, row count or postcode uniqueness mismatch")
db.execute(f"""copy (select district, count(*) as units,
    count(*) filter (where latitude is not null and pqi in {eligible}) as eligible_units
    from units group by district order by district) to '.cache/coverage.csv' (header)""")
db.execute(f"create view eligible as from units where pqi in {eligible} and latitude is not null and longitude is not null")
db.execute(Path("models/entries.sql").read_text())
meta = dict(version=receipt["release"], sha256=receipt["sha256"],
            dataset=receipt.get("source", "Code-Point Open"))
Path("src/snapshot.generated.ts").write_text("export default " + json.dumps(meta) + ";\n")
