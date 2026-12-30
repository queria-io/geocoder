"""ESA WorldCover 2021 v200 from VITO on AWS Open Data, CC BY 4.0."""

import hashlib
import shutil
import time
from pathlib import Path
from urllib.request import urlopen

cache = Path(".cache/worldcover")
cache.mkdir(exist_ok=True)
base = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
tiles = [
    "N15W063",
    "N12W063",
    "S21E054",
    "S24E054",
    "N03W054",
    "N03W057",
    "N00W054",
    "N00W057",
    "N18W066",
    "N15W066",
]


def name(tile):
    return f"ESA_WorldCover_10m_2021_v200_{tile}_Map.tif"


if __name__ == "__main__":
    for tile in tiles:
        path = cache / name(tile)
        if not path.exists():
            if shutil.disk_usage(cache).free < 6_500_000_000:
                raise SystemExit("Disk reserve")
            time.sleep(1.5)
            temp = path.with_suffix(".part")
            with (
                urlopen(base + path.name, timeout=150) as source,
                temp.open("wb") as out,
            ):
                shutil.copyfileobj(source, out)
                if source.headers.get("Content-Length") and out.tell() != int(
                    source.headers["Content-Length"]
                ):
                    raise ValueError("Truncated image")
            temp.replace(path)
        with path.open("rb") as f:
            print(
                path.name,
                path.stat().st_size,
                hashlib.file_digest(f, "sha256").hexdigest(),
                flush=True,
            )
