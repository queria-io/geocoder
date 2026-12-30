"""Compact parcel proxy diagnostic, excluding previously used sales and queries."""

import gzip
import hashlib
import json
import math
from pathlib import Path

import duckdb
import shapely
from pyproj import Transformer

cache = Path(".cache/u")
cache.mkdir(exist_ok=True)
db = duckdb.connect(config={"threads": 1, "memory_limit": "1GB"})
groups = {"dev": [], "check": []}
for dep in ("971", "972", "973", "974"):
    root = Path(".cache/replication" if dep in {"971", "974"} else ".cache/earth")
    prior = set()
    files = [
        root / f"test-{dep}.json",
        *[
            Path(f".cache/{panel}/test-{dep}.json")
            for panel in ("islands", "footprints", "worldcover")
        ],
    ]
    if dep in {"971", "974"}:
        files.extend(Path(f".cache/panel/{dep}-{s}.json") for s in ("dev", "check"))
    if dep == "971":
        files.extend(Path(f".cache/sxm/{s}.json") for s in ("dev", "check", "reserve"))
    for file in files:
        prior.update((r["city"], r["address"]) for r in json.loads(file.read_text()))
    for year, prefix in enumerate(
        ["e9d5b8", "70f90b", "272480", "061a8a", "85854e", "18f4c6"], 2021
    ):
        (file,) = root.glob(prefix + "*.parquet")
        db.execute(
            f"create or replace view y{year} as select * from '{file}' where left(city,3)='{dep}'"
        )
    homes = {
        p: (c, a, k)
        for p, c, a, k in db.execute("""
    with sales as (from y2022 union all from y2023 union all from y2024 union all from y2025),
    excluded as (from y2026 union all from y2021),
    clean as (select distinct * from sales
    qualify min(address) over(partition by parcel)=max(address) over(partition by parcel)
    and min(parcel) over(partition by city,address)=max(parcel) over(partition by city,address)
    and min(kind) over(partition by parcel)=max(kind) over(partition by parcel))
    select parcel,city,address,kind from clean anti join excluded using(parcel) anti join excluded e using(city,address)
    """).fetchall()
        if (c, a) not in prior
    }
    tr = Transformer.from_crs(
        4326, {"971": 5490, "972": 5490, "973": 2972, "974": 2975}[dep], always_xy=True
    )
    with gzip.open(root / f"plot{dep}.gz") as f:
        for line in f:
            if (
                not line.startswith(b'{"type":"Feature",')
                or line.split(b'"', 8)[7].decode() not in homes
            ):
                continue
            record, _ = json.JSONDecoder().raw_decode(line.decode())
            city, address, kind = homes.pop(record["id"])
            plot = shapely.geometry.shape(record["geometry"])
            if not plot.is_valid or not plot.contains(plot.centroid):
                continue
            metric = shapely.transform(plot, tr.transform, interleaved=False)
            x, y, u, v = metric.bounds
            if not 60 < metric.area < 12000 or math.hypot(u - x, v - y) > 150:
                continue
            label = address.split(" ", 1)[1].split(" " + dep)[0]
            group = hashlib.sha256(("fr-u/" + city + "/" + label).encode()).digest()[0]
            split = "dev" if group < 128 else "check"
            groups[split].append(
                {
                    "dep": dep,
                    "city": city,
                    "kind": kind,
                    "address": address,
                    "lat": plot.centroid.y,
                    "lon": plot.centroid.x,
                }
            )
    print(
        dep,
        [sum(r["dep"] == dep for r in rows) for rows in groups.values()],
        flush=True,
    )
for split, rows in groups.items():
    out = cache / (split + ".json")
    out.write_text(json.dumps(rows))
    print(split, len(rows), hashlib.sha256(out.read_bytes()).hexdigest(), flush=True)
