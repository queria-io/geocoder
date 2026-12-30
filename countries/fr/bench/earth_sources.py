"""Download archived departmental inputs. Stop on any HTTP error."""

import hashlib
import os
import shutil
import time
from pathlib import Path
from urllib.request import urlopen

replication = os.environ.get("FR_REPLICATION") == "1"
root = Path(".cache/replication" if replication else ".cache/earth")
root.mkdir(exist_ok=True)
areas = ["972", "973", "23", "48", "19", "32", "24"]
if replication:
    areas = ["971", "974", "46", "15", "12", "87", "16"]
rural = os.environ.get("FR_RURAL") == "1"
if rural:
    if replication:
        raise ValueError("Select one panel")
    root = Path(".cache/rural")
    root.mkdir(exist_ok=True)
    areas = ["08", "53", "61"]
base = "https://cadastre.data.gouv.fr/data/etalab-cadastre/2026-06-01/geojson/departements/{}/cadastre-{}-"
if __name__ == "__main__":
    for prefix, template in [
        (
            "ban",
            "https://adresse.data.gouv.fr/data/ban/adresses/2023-06-07/csv/adresses-{}.csv.gz",
        ),
        ("building", base + "batiments.json.gz"),
        ("plot", base + "parcelles.json.gz"),
    ]:
        for dep in areas:
            out = root / f"{prefix}{dep}.gz"
            if not out.exists():
                if shutil.disk_usage(root).free < 6500000000:
                    raise SystemExit("Disk reserve")
                time.sleep(1.4)
                with (
                    urlopen(template.format(dep, dep), timeout=250) as f,
                    out.with_suffix(".part").open("wb") as h,
                ):
                    shutil.copyfileobj(f, h)
                out.with_suffix(".part").replace(out)
            with out.open("rb") as f:
                print(
                    out.name,
                    out.stat().st_size,
                    hashlib.file_digest(f, "sha256").hexdigest(),
                    flush=True,
                )
