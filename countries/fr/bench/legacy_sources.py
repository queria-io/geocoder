"""Complete the June 2023 BAN cache for departments with fiscal evaluation rows."""

import hashlib
import json
import shutil
import sys
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import urlopen

root = Path(".cache/legacy")
root.mkdir(exist_ok=True)
stop = root / "blocked"
for dep in sorted({r["dep"] for r in json.loads(Path(sys.argv[1]).read_text())}):
    if not dep.isalnum() or not (Path(".cache/points") / (dep + ".parquet")).is_file():
        raise ValueError("Unknown department")
    name = "ban" + dep + ".gz"
    path = next(
        (
            p
            for k in ("panel", "earth", "replication")
            if (p := Path(".cache", k, name)).exists()
        ),
        root / name,
    )
    if not path.exists():
        if stop.exists() or shutil.disk_usage(root).free < 6500000000:
            raise SystemExit("Stopped or low disk")
        time.sleep(1.4)
        url = f"https://adresse.data.gouv.fr/data/ban/adresses/2023-06-07/csv/adresses-{dep}.csv.gz"
        temp = path.with_suffix(".part")
        try:
            with urlopen(url, timeout=180) as src, temp.open("wb") as dst:
                shutil.copyfileobj(src, dst)
        except HTTPError as exc:
            if exc.code in (403, 429):
                stop.write_text(str(exc.code))
            raise
        temp.replace(path)
    with path.open("rb") as stream:
        print(dep, path, hashlib.file_digest(stream, "sha256").hexdigest(), flush=True)
