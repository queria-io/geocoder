"""Experimental land-cover proxy, never a rooftop or a verified parcel interior.

© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data
(2021) processed by ESA WorldCover consortium. CC BY 4.0, doi:10.5281/zenodo.7254221.
"""

import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tempfile


CROP_HASH = "d731c81529d1f3b87a1eeb1af444211415945bd7b80a3b6c1defa94f0e13c176"


def proxies(pixels, sites):
    import numpy as np
    from scipy import ndimage
    from scipy.spatial import cKDTree

    labels, _ = ndimage.label(pixels == 50)
    y, x = np.nonzero(labels)
    group = labels[y, x]
    area = np.bincount(group)[1:]
    centers = np.column_stack([np.bincount(group, v)[1:] / area for v in (x, y)])
    # Pixel centers in the pinned 10 m WGS84 crop.
    coords = [-83.27, 30.46] + (centers + 0.5) * [1 / 12000, -1 / 12000]
    scale = np.array([np.cos(np.deg2rad(30)), 1])
    tree = cKDTree(sites * scale)
    dist, owner = tree.query(coords * scale)
    spacing = tree.query(sites * scale, k=2)[0][:, 1]
    # Half the nearest-neighbor spacing gives disjoint search disks.
    inside = np.where(2 * dist < spacing[owner])[0]
    counts = np.bincount(owner[inside], minlength=len(sites))
    for j in inside:
        if counts[owner[j]] == 1:
            yield int(owner[j]), *coords[j], int(j + 1)


def stage(db, source):
    crop = Path(".cache/worldcover.bin")
    with crop.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != CROP_HASH:
            raise ValueError("Unexpected land cover crop")
    db.read_parquet(str(source)).create_view("original_sites")
    with tempfile.TemporaryDirectory(dir=".cache") as td:
        output = Path(td) / "cover.csv"
        coords = Path(td) / "sites.csv"
        db.execute(
            f"copy (select id,lng,lat from original_sites order by id) to '{coords}' (header false)"
        )
        subprocess.run(
            [
                os.environ.get("COVER_PYTHON", sys.executable),
                __file__,
                coords,
                crop,
                output,
            ],
            check=True,
        )
        db.read_csv(str(output), header=True).create_view("cover")
        result = Path(".cache/cover.parquet")
        db.execute(f"""copy (select p.* replace (
            coalesce(c.x,p.lng) as lng, coalesce(c.y,p.lat) as lat,
            if(c.id is null,p.placement,'Built-up proxy (unverified)') as placement,
            if(c.id is null,p.provider,p.provider||' + ESA WorldCover 2021 v200 (CC BY 4.0, modified), crop 12121 component '||c.component) as provider)
            from original_sites p left join cover c using(id)) to '{result}' (format parquet)""")
        print(
            "Built-up proxies",
            db.execute("select count(*) from cover").fetchall()[0][0],
        )
        return result


if __name__ == "__main__":
    import csv
    import numpy as np

    source, crop, output = sys.argv[1:]
    with open(source) as f:
        rows = list(csv.reader(f))
    sites = np.array([r[1:] for r in rows], dtype=float)
    pixels = np.fromfile(crop, dtype="uint8").reshape(7080, 6240)
    with open(output, "w") as f:
        writer = csv.writer(f)
        writer.writerow(["id", "x", "y", "component"])
        for i, x, y, n in proxies(pixels, sites):
            writer.writerow([rows[i][0], x, y, n])
