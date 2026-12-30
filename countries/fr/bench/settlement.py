"""DLR World Settlement Footprint 2019 v1, CC BY 4.0. Retrieve whole tiles."""

import hashlib
import shutil
import time
from urllib.error import HTTPError
from urllib.request import urlopen

from earth_sources import replication, root, rural

tiles = [(-62, 14), (-54, 4), (-52, 4), (-56, 4), (-52, 2), (-54, 2), (-56, 2)] + [
    (x, y) for x in [-2, 0, 2, 4] for y in [42, 44, 46]
]
if replication:
    tiles = [(-62, 14), (-62, 16), (-64, 16), (54, -22)] + [
        (x, y) for x in [-2, 0, 2] for y in [42, 44, 46]
    ]
if rural:
    tiles = [(-2, 46), (-2, 48), (0, 48), (2, 48), (4, 48), (4, 50)]
for x, y in tiles:
    name = f"WSF2019_v1_{x}_{y}.tif"
    path = root / name
    if not path.exists():
        time.sleep(1.5)
        try:
            with (
                urlopen(
                    "https://download.geoservice.dlr.de/WSF2019/files/" + name,
                    timeout=120,
                ) as f,
                path.with_suffix(".part").open("wb") as h,
            ):
                shutil.copyfileobj(f, h)
            path.with_suffix(".part").replace(path)
        except HTTPError as exc:
            if exc.code != 404:
                raise
            print(name, "missing", flush=True)
            continue
    print(
        name,
        path.stat().st_size,
        hashlib.sha256(path.read_bytes()).hexdigest(),
        flush=True,
    )
