"""Consume only verified projections. No remote writes."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

import duckdb

def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

folder = Path(sys.argv[1]).resolve()
regions = sys.argv[2:] or "ACT NSW NT QLD SA TAS VIC WA OT".split()
cache = Path(".cache")
cache.mkdir(exist_ok=True)
parts = []
for region in regions:
    if region not in "ACT NSW NT QLD SA TAS VIC WA OT".split():
        raise ValueError("Unknown region")
    path = folder / (region + ".parquet")
    meta = json.loads(path.with_suffix(".json").read_text())
    if (meta["region"] != region or meta["sha256"] != digest(path)
            or meta["source_sha256"] != os.environ["GNAF_SHA256"]):
        raise ValueError("Receipt mismatch")
    parts.append(str(path))

cap = os.sysconf("SC_PHYS_PAGES") * os.sysconf("SC_PAGE_SIZE")
cg = Path("/sys/fs/cgroup/memory.max")
if cg.exists() and cg.read_text().strip().isdigit():
    cap = min(cap, int(cg.read_text()))
db = duckdb.connect(config={"threads": 1, "memory_limit": f"{min(1024,cap//2000000)}MB"})
sql = Path("models/points.sql").read_text()
with subprocess.Popen(["node", "scripts/emit.mjs"], stdin=subprocess.PIPE, text=True) as child:
    cursor = db.execute(sql, {"paths": parts})
    columns = [c[0] for c in cursor.description]
    while rows := cursor.fetchmany(2048):
        if shutil.disk_usage(cache).free < 6 * 1024**3:
            raise RuntimeError("Insufficient free space")
        for row in rows:
            child.stdin.write(json.dumps(dict(zip(columns,row))) + "\n")
if child.returncode:
    raise RuntimeError("Index projection failed")
db.close()
subprocess.run(["node_modules/.bin/sdb", "build"], check=True)
