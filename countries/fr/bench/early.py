"""Build a separate, pre-survey Lyon reader. No transaction files enter this build."""

import hashlib
import os
import shutil
import subprocess
from pathlib import Path
from urllib.request import urlretrieve

import duckdb

root = Path.cwd()
folder = root / ".cache/early"
(folder / ".cache/points").mkdir(parents=True, exist_ok=True)
(folder / "src").mkdir(exist_ok=True)
raw = root / ".cache/roof/archive.gz"
raw.parent.mkdir(exist_ok=True)
if not raw.exists():
    urlretrieve(
        "https://adresse.data.gouv.fr/data/ban/adresses/2023-06-07/csv/adresses-69.csv.gz",
        raw,
    )
digest = hashlib.sha256(raw.read_bytes()).hexdigest()
if digest != "f78e4b9274a3ac8d59424b21d19c668ece3f1f0627b648ab15c8fed83af8a0ec":
    raise ValueError("Unexpected archive")
for name in ["node_modules", "macros"]:
    if not (folder / name).exists():
        (folder / name).symlink_to(root / name, target_is_directory=True)
for name in ["sdb.config.ts", "package.json"]:
    shutil.copyfile(root / name, folder / name)
db = duckdb.connect(config={"memory_limit": "1GB", "threads": 1})
db.execute(f"""copy (select *,lon::double longitude,lat::double latitude,'69' as department,
 date '2023-06-07' updated,row_number() over () source_row,'{digest}' source_sha256
 from read_csv('{raw}',delim=';',quote='"',escape='"',header=true,all_varchar=true,parallel=false))
 to '{folder}/.cache/points/69.parquet' (format parquet)""")
print(
    db.execute(f"select count(*) from '{folder}/.cache/points/69.parquet'").fetchone()
)
db.close()
for script, flag in [("entries", ""), ("aux", "AUXILIARY"), ("places", "LOCALITIES")]:
    env = {
        **os.environ,
        "PRE_SURVEY": "1",
        "WITHHELD": "",
        "AUXILIARY": "",
        "LOCALITIES": "",
    }
    if flag:
        env[flag] = "1"
    subprocess.run(
        ["python", str(root / f"scripts/{script}.py")], cwd=folder, env=env, check=True
    )
    subprocess.run(["node_modules/.bin/sdb", "build"], cwd=folder, env=env, check=True)
