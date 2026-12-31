"""Materialize the pinned ESA WorldCover 2021 map window with GDAL."""

import hashlib
from pathlib import Path
import subprocess
import tempfile

from download import get, root
from parcel_cover import CROP_HASH

tiles = {
    30: "30581988a352e982fbf17741ff187c2a6ded7f467822a728554a41025bf56a53",
    27: "fa48aac24b97d79dfb73b116202edc63552030f0023c716fa4a8c64fb7ceb641",
}
base = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"


def check(path, expected):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != expected:
            raise ValueError("WorldCover content changed")


def crop(files, target):
    with tempfile.TemporaryDirectory(dir=target.parent) as td:
        vrt = Path(td) / "map.vrt"
        out = Path(td) / "crop.bin"
        subprocess.run(["gdalbuildvrt", "-q", vrt, *files], check=True)
        subprocess.run(
            [
                "gdal_translate",
                "-q",
                "-of",
                "ENVI",
                "-projwin",
                "-83.27",
                "30.46",
                "-82.75",
                "29.87",
                vrt,
                out,
            ],
            check=True,
        )
        check(out, CROP_HASH)
        out.replace(target)


if __name__ == "__main__":
    files = []
    for lat, digest in tiles.items():
        name = f"ESA_WorldCover_10m_2021_v200_N{lat}W084_Map.tif"
        path = get(name, base + name)
        check(path, digest)
        files.append(path)
    crop(files, root / "worldcover.bin")
