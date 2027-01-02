"""Private Saint-Martin district diagnostic using cadastral parcels, never transaction coordinates."""

import gzip
import hashlib
import json
import sys
from pathlib import Path

import duckdb
import shapely
from pyproj import Transformer

cache = Path(".cache/sxm")
cache.mkdir(exist_ok=True)
source = Path(".cache/replication")
db = duckdb.connect(config={"threads": 1, "memory_limit": "1GB"})
for year, path in enumerate(["70f90b", "272480", "061a8a", "85854e", "18f4c6"], 2022):
    (file,) = source.glob(path + "*.parquet")
    db.execute(f"create view y{year} as select * from '{file}' where city='97127'")
prior = set()
for panel in [
    "panel/971-check",
    "panel/971-dev",
    "replication/test-971",
    "worldcover/test-971",
    "footprints/test-971",
    "islands/test-971",
]:
    prior.update(
        r["address"]
        for r in json.loads(Path(f".cache/{panel}.json").read_text())
        if r["city"] == "97127"
    )
(older,) = source.glob("e9d5b8*.parquet")
reserve = "--reserve" in sys.argv
recent = "from y2022 union all from y2023 union all from y2024 union all from y2025"
early = f"select * from '{older}' where city='97127'"
sales, excluded = (early, recent) if reserve else (recent, early)
homes = {
    p: (a, k)
    for p, a, k in db.execute(f"""
with sales as ({sales}),
excluded as (from y2026 union all {excluded}),
clean as (select distinct * from sales
qualify min(address) over(partition by parcel)=max(address) over(partition by parcel)
and min(parcel) over(partition by address)=max(parcel) over(partition by address)
and min(kind) over(partition by parcel)=max(kind) over(partition by parcel))
select parcel,address,kind from clean anti join excluded using(parcel) anti join excluded e using(address)
""").fetchall()
    if a not in prior
}
print("eligible", len(homes))
project = Transformer.from_crs(4326, 5490, always_xy=True)
groups = {"reserve": []} if reserve else {"dev": [], "check": []}
with gzip.open(source / "plot971.gz") as f:
    for line in f:
        if (
            not line.startswith(b'{"type":"Feature",')
            or line.split(b'"', 8)[7].decode() not in homes
        ):
            continue
        record, _ = json.JSONDecoder().raw_decode(line.decode())
        address, kind = homes.pop(record["id"])
        plot = shapely.geometry.shape(record["geometry"])
        if not plot.is_valid or not plot.contains(plot.centroid):
            continue
        area = shapely.transform(plot, project.transform, interleaved=False).area
        if not 60 < area < 5000:
            continue
        street = address.split(" ", 1)[1].split(" 97150 ")[0]
        split = (
            "check"
            if hashlib.sha256(("sxm-1/" + street).encode()).digest()[0] < 128
            else "dev"
        )
        groups["reserve" if reserve else split].append(
            {
                "city": "97127",
                "dep": "971",
                "kind": kind,
                "address": address,
                "lat": plot.centroid.y,
                "lon": plot.centroid.x,
            }
        )
for split, rows in groups.items():
    out = cache / (split + ".json")
    out.write_text(json.dumps(rows))
    print(split, len(rows), hashlib.sha256(out.read_bytes()).hexdigest())
