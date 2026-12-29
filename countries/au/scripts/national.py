"""Build from a pinned Minus34 distribution. Run from countries/au."""
import hashlib
import os
import json
from pathlib import Path
import shutil
import subprocess
import sys
import duckdb

aliases = sys.argv[2:] == ["--aliases"]
if sys.argv[2:] and not aliases:
    raise ValueError("Unknown build option")
name = "aliases" if aliases else "entries"
root = Path(sys.argv[1]).resolve()
receipt = (root/"receipt.json").read_bytes()
sha = hashlib.sha256(receipt).hexdigest()
files = json.loads(receipt)
if len(files)!=(13 if aliases else 34) or sha!=json.loads(Path("models/release.json").read_text())["aliases" if aliases else "sha256"]:
    raise ValueError("Unexpected national snapshot")
paths=[]
for row in files:
    path=root/Path(row["url"]).name
    with path.open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest()!=row["sha256"]:
            raise ValueError("Source digest mismatch")
    paths.append(str(path))
if shutil.disk_usage(".").free < 19*1024**3:
    raise RuntimeError("Insufficient workspace")
Path(".cache").mkdir(exist_ok=True)
sql=Path("models/national.sql").read_text()
# The same dictionary drives the client and the build. Preserve the first
# street word even when it happens to be a type.
types=json.loads(Path("src/types.json").read_text())
expr="""array_to_string(list_transform(string_split(cleaned,' '),
 lambda w,i: if(i<=2,w,case w """ + " ".join(
    f"when '{k}' then '{v}'" for k,v in types.items()
) + " else w end)), ' ')"
sql=sql.replace("/* normalized */ cleaned",expr)
if aliases:
    sql = "select * from (" + sql + ") where starts_with(k,'P:')"
with duckdb.connect(config={"memory_limit":"3GB","threads":4}) as db:
    db.execute("set preserve_insertion_order=false")
    db.execute("copy ("+sql+f") to '.cache/{name}.parquet' (compression zstd)",{"paths":paths})
    print(db.sql(f"select left(k,2), count(*) from '.cache/{name}.parquet' group by 1").fetchall(),flush=True)
subprocess.run(["node_modules/.bin/sdb","build"],check=True, env={**os.environ,"AU_ALIAS_BUILD":str(int(aliases))})
