"""Class-6 return occupancy in CC46 or Lambert-93. Only derivatives and download receipts persist."""

import base64
import hashlib
import json
import os
import re
import shutil
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import laspy
import numpy as np
import scipy.ndimage as ndi
import shapely
from lidar_area import area, craig
from lidar_area import flags as area_flags
from lidar_area import folder as root
from pyproj import Transformer

plan = json.loads((root / "plan.json").read_text())
world = Transformer.from_crs(2154 if craig else 3946, 4326, always_xy=True)


gate = threading.Lock()
stop = (Path(".cache/ain") if craig else root) / "blocked"


def fetch(url):
    with gate:
        time.sleep(1.4)
        if stop.exists() or shutil.disk_usage(root).free < 7_000_000_000:
            raise SystemExit("Stopped")
    try:
        if craig:
            # Public WebDAV share published in the CRAIG catalogue.
            share = base64.b64encode(b"opendata:").decode()
            request = Request(url)
            request.add_unredirected_header("Authorization", "Basic " + share)
            return urlopen(request, timeout=180)
        return urlopen(url, timeout=180)
    except HTTPError as exc:
        if exc.code in (403, 429):
            stop.write_text(str(exc.code))
        raise


def load(tile):
    name = tile["nom"]
    url = tile["url"].strip()
    if craig:
        prefix = "https://drive.opendata.craig.fr/public.php/webdav/altimetrie/2021_lidar/02_Semis_classe/"
        if not re.fullmatch(r"[0-9]+-[0-9]+", name) or not re.fullmatch(
            re.escape(prefix) + r"[A-Za-z0-9_-]+/" + name + r"\.laz", url
        ):
            raise ValueError("Review CRAIG tile URL")
    elif (
        not re.fullmatch(r"[0-9]+_[0-9]+", name)
        or url
        != "https://data.grandlyon.com/files/grandlyon/imagerie/mnt2023/lidar/laz/"
        + name
        + ".laz"
    ):
        raise ValueError("Review tile URL")
    dest = root / (name + ".npz")
    meta = dest.with_suffix(".json")
    if not dest.exists():
        if shutil.disk_usage(root).free < 6_000_000_000:
            raise SystemExit("Disk reserve")
        temp = dest.with_suffix(".laz")
        if not temp.exists() or not (reserve or craig):
            with (
                fetch(url) as response,
                temp.with_suffix(".part").open("wb") as f,
            ):
                shutil.copyfileobj(response, f)
            temp.with_suffix(".part").replace(temp)
        if "--stage" in sys.argv:
            return None
        with temp.open("rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        cells = np.zeros((1000, 1000), dtype=np.int32)
        n = 0
        # Opt in to parallel decoding within one tile on a bounded Rayon pool.
        backend = (
            laspy.LazBackend.LazrsParallel
            if os.environ.get("RAYON_NUM_THREADS") in {"2", "3", "4"}
            else laspy.LazBackend.Lazrs
        )
        with laspy.open(temp, laz_backend=backend) as file:
            if craig:
                for axis, key in enumerate(["x_min", "y_min"]):
                    if (
                        file.header.mins[axis] < tile[key] - 0.1
                        or file.header.maxs[axis] > tile[key] + 500.1
                    ):
                        raise ValueError("Tile outside declared grid")
            for points in file.chunk_iterator(250000):
                n += len(points)
                p = points[points.classification == 6]
                a = np.floor((np.asarray(p.x) - tile["x_min"]) * 2).astype(int)
                b = np.floor((np.asarray(p.y) - tile["y_min"]) * 2).astype(int)
                ok = (a >= 0) & (a < 1000) & (b >= 0) & (b < 1000)
                np.add.at(cells, (a[ok], b[ok]), 1)
            if n != file.header.point_count:
                raise ValueError("Truncated LAZ")
        meta.write_text(
            json.dumps(
                {
                    "url": url,
                    "date": datetime.now(UTC).isoformat(),
                    "campaign": tile["campagne_releve"],
                    "points": n,
                    "sha256": digest,
                    "buildings": int(cells.sum()),
                }
            )
        )
        with dest.with_suffix(".part").open("wb") as f:
            np.savez_compressed(f, cells=cells)
        dest.with_suffix(".part").replace(dest)
        temp.unlink()
    return np.load(dest)["cells"]


def estimate(tile, cells, rows):
    # Keep one contiguous building and reject shared or truncated footprints.
    mask = ndi.binary_closing(cells >= 2, structure=np.ones((3, 3)))
    labels, _n = ndi.label(mask)
    sizes = np.bincount(labels.ravel())
    labels[sizes[labels] < 80] = 0
    for row in rows:
        plot = shapely.from_wkb(row["wkb"])
        x, y = tile["x_min"], tile["y_min"]
        a, b, c, d = plot.bounds
        i, j = int((a - x) * 2), int((b - y) * 2)
        sub = labels[i : int((c - x) * 2) + 1, j : int((d - y) * 2) + 1]
        u, v = np.nonzero(sub)
        xx = x + (i + u + 0.5) / 2
        yy = y + (j + v + 0.5) / 2
        inside = shapely.contains_xy(plot, xx, yy)
        ids = sub[u, v]
        codes, counts = np.unique(ids[inside], return_counts=True)
        if sum(counts >= 80) != 1:
            continue
        code = codes[counts.argmax()]
        if counts.max() < 160:
            continue
        isolated = bool(counts.max() >= sizes[code] * 0.95)
        use = (ids == code) & inside
        px, py = xx[use].mean(), yy[use].mean()
        if (
            not shapely.contains_xy(plot, px, py)
            or labels[int((px - x) * 2), int((py - y) * 2)] != code
        ):
            continue
        lon, lat = world.transform(px, py)
        yield {
            **({"hard": row["hard"]} if "hard" in row else {}),
            "isolated": isolated,
            "city": row["city"],
            "dep": row["dep"],
            "address": row["address"],
            "kind": row["kind"],
            "lat": lat,
            "lon": lon,
        }


if craig:
    count = int(sys.argv[1])
    flags = set(sys.argv[2:])
    fresh = "--fresh" in flags
    diagnostic = "--diagnostic" in flags
    if area not in {"ain", "puy"} and flags - (area_flags | {"--stage"}):
        raise SystemExit("Invalid department options")
    if flags - {
        *area_flags,
        "--fresh",
        "--stage",
        "--diagnostic",
    } or (diagnostic and flags != {"--ain", "--diagnostic"}):
        raise SystemExit("Invalid survey options")
    if fresh or diagnostic:
        original = plan
        previous = 24 if area == "puy" else 15
        used = {r["city"] for t in original[:previous] for r in t["rows"]}
        plan = [
            t
            for t in original[previous:]
            if all(r["city"] not in used for r in t["rows"])
        ]
    if not 1 <= count <= len(plan):
        raise SystemExit("Invalid number of tiles")
    if diagnostic:
        # Reserve whole towns before geometry filtering or scoring.
        used.update(r["city"] for t in plan[:count] for r in t["rows"])
        samples = []
        for t in original:
            for row in t["rows"]:
                if row["city"] in used:
                    continue
                plot = shapely.from_wkb(row["wkb"])
                if not plot.contains(plot.centroid):
                    continue
                lon, lat = world.transform(plot.centroid.x, plot.centroid.y)
                samples.append(
                    {k: v for k, v in row.items() if k != "wkb"}
                    | {"lat": lat, "lon": lon}
                )
        out = root / "diagnostic.json"
        out.write_text(json.dumps(samples))
        print(
            len(samples),
            len({r["city"] for r in samples}),
            hashlib.sha256(out.read_bytes()).hexdigest(),
        )
        raise SystemExit(0)
    reserve = False
    if "--stage" in sys.argv:
        with ThreadPoolExecutor(max_workers=3) as pool:
            for i, _ in enumerate(
                pool.map(load, (t["tile"] for t in plan[: int(sys.argv[1])]))
            ):
                print("staged", i, flush=True)
        raise SystemExit(0)
    rows = []
    for index, item in enumerate(plan[: int(sys.argv[1])]):
        tile = item["tile"]
        rows.extend(
            row for row in estimate(tile, load(tile), item["rows"]) if row["isolated"]
        )
        print(index, tile["nom"], len(item["rows"]), len(rows), flush=True)
    if not rows or len({(r["city"], r["address"]) for r in rows}) != len(rows):
        raise ValueError("Empty or repeated inputs")
    if fresh and (root / "diagnostic.json").exists():
        dev = json.loads((root / "diagnostic.json").read_text())
        if {r["city"] for r in dev} & {r["city"] for r in rows}:
            raise ValueError("Municipality overlaps diagnostic sample")
    out = root / ("fresh.json" if fresh else "check.json")
    out.write_text(json.dumps(rows))
    print("check", len(rows), hashlib.sha256(out.read_bytes()).hexdigest())
    raise SystemExit(0)


# Include dense pilot tiles, then prioritize detached-house density without reference to answers.
plan = plan[:3] + sorted(
    plan[3:], key=lambda d: -sum(r["kind"] == "Maison" for r in d["rows"])
)
# Fresh towns and tiles, excluding every municipality in the first 55 tiles
# before geometric filtering. Use only the original holdout stratum.
reserve = "--reserve" in sys.argv
additional = "--additional" in sys.argv
initial = plan
if additional or reserve:
    seen = {row["city"] for item in plan[:55] for row in item["rows"]}

    def eligible(row):
        return (
            row["city"] not in seen
            and hashlib.sha256(("fr1/" + row["city"]).encode()).hexdigest()[0] < "3"
        )

    plan = [
        {"tile": item["tile"], "rows": list(filter(eligible, item["rows"]))}
        for item in plan[55:]
    ]
    plan = sorted(
        [item for item in plan if item["rows"]], key=lambda item: -len(item["rows"])
    )
    plan = plan[:30] + sorted(
        plan[30:], key=lambda item: -sum(r["kind"] == "Maison" for r in item["rows"])
    )
if reserve:
    # Exclude entire tiles from both earlier rounds, not just matched addresses.
    used = {t["tile"]["nom"] for t in initial[:55] + plan[:60]}
    plan = [
        {
            "tile": t["tile"],
            "rows": [
                x
                for x in t["rows"]
                if hashlib.sha256(("fr1/" + x["city"]).encode()).hexdigest()[0] < "3"
            ],
        }
        for t in initial
        if t["tile"]["nom"] not in used
    ]
    plan = sorted(
        [t for t in plan if t["rows"]],
        key=lambda t: (-len(t["rows"]), t["tile"]["nom"]),
    )
extension = "--extension" in sys.argv
if extension:
    if not reserve:
        raise SystemExit("Use --reserve with --extension")
    plan = plan[60:]
continuation = "--continuation" in sys.argv
if continuation:
    if not extension:
        raise SystemExit("Use --reserve --extension with --continuation")
    # Skip all 40 earlier extension tiles, including those yielding no roofs.
    plan = plan[40:]
    if (
        any(
            (root / (item["tile"]["nom"] + ".npz")).exists()
            for item in plan[: int(sys.argv[1])]
        )
        and "--stage" in sys.argv
    ):
        raise SystemExit("Already processed tiles")
if "--stage" in sys.argv:
    if not reserve:
        raise SystemExit("Reserve only")
    with ThreadPoolExecutor(max_workers=4) as pool:
        for i, _ in enumerate(
            pool.map(load, [item["tile"] for item in plan[: int(sys.argv[1])]])
        ):
            print("staged", i, flush=True)
    raise SystemExit(0)
sets = {"dev": [], "check": []}
for index, item in enumerate(plan[: int(sys.argv[1])]):
    tile = item["tile"]
    if "--pilot" in sys.argv and not (root / (tile["nom"] + ".npz")).exists():
        break
    try:
        cells = load(tile)
    except (OSError, ValueError, laspy.errors.LaspyException) as e:
        print(index, tile["nom"], getattr(e, "code", type(e).__name__), flush=True)
        if isinstance(e, HTTPError) and e.code in [403, 429]:
            raise SystemExit(1)
        if reserve or index == 0:
            raise
        continue
    for row in estimate(tile, cells, item["rows"]):
        split = hashlib.sha256(("fr1/" + row["city"]).encode()).hexdigest()[0]
        sets["check" if split < "3" else "dev"].append(row)
    print(
        index,
        tile["nom"],
        len(item["rows"]),
        *[len(v) for v in sets.values()],
        flush=True,
    )
for key, rows in sets.items():
    if (additional or reserve) and key == "dev":
        continue
    prefix = (
        "continuation-"
        if continuation
        else "extension-"
        if extension
        else "reserve-"
        if reserve
        else "additional-"
        if additional
        else "pilot-"
        if "--pilot" in sys.argv
        else ""
    )
    out = root / (prefix + key + ".json")
    out.write_text(json.dumps(rows))
    print(key, len(rows), hashlib.sha256(out.read_bytes()).hexdigest())
