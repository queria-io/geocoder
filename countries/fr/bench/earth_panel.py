"""Link sales to DLR settlement pixels without querying an address index."""

import csv
import gzip
import hashlib
import json
import math
import re
import sys
from pathlib import Path

import duckdb
import numpy as np
import rasterio
import shapely
from earth_sources import areas, replication, root, rural
from pyproj import Transformer
from scipy.ndimage import label
from worldcover import cache as esa_cache
from worldcover import name as esa_name

esa = "--worldcover" in sys.argv
if esa and (rural or "--older" in sys.argv):
    raise ValueError("Use the two original overseas source caches")
grid = {}


def locate(dep, plot, building):
    # Use a local, padded window. Never mistake a cropped patch for a whole one.
    x, y = building.centroid.coords[0]
    step = 3 if esa else 2
    key = (step * math.floor(x / step), step * math.floor(y / step))
    if key not in grid:
        if esa:
            west, south = key
            tile = f"{'S' if south < 0 else 'N'}{abs(south):02d}{'W' if west < 0 else 'E'}{abs(west):03d}"
            grid[key] = rasterio.open(esa_cache / esa_name(tile))
        else:
            grid[key] = rasterio.open(root / f"WSF2019_v1_{key[0]}_{key[1]}.tif")
    ds = grid[key]
    r, c = ds.index(x, y)
    w = rasterio.windows.Window(c - 20, r - 20, 41, 41)
    data = ds.read(1, window=w)
    if data.shape != (41, 41):
        return
    settled = data == (50 if esa else 255)
    rows, cols = np.nonzero(settled)
    t = ds.window_transform(w)
    xs, ys = t * (cols + 0.5, rows + 0.5)
    inside = shapely.contains_xy(building, xs, ys)
    if not inside.any():
        return
    labels, _ = label(settled, structure=np.ones((3, 3)))
    ids = labels[rows, cols]
    choices = np.unique(ids[inside])
    if len(choices) != 1:
        return
    use = ids == choices[0]
    # The first estimate uses the complete component, with the roof only a check.
    if not use[(rows == 0) | (rows == 40) | (cols == 0) | (cols == 40)].any():
        a, b = float(xs[use].mean()), float(ys[use].mean())
        if (
            shapely.contains_xy(building, a, b)
            and np.ptp(rows[use]) <= 10
            and np.ptp(cols[use]) <= 10
        ):
            return a, b, "whole"
    # The second estimate is conditional on the administrative parcel.
    pixels = shapely.contains_xy(plot, xs, ys)
    if pixels.sum() == 1:
        return float(xs[inside][0]), float(ys[inside][0]), "single"
    a, b = float(xs[inside].mean()), float(ys[inside].mean())
    if shapely.contains_xy(building, a, b):
        return a, b, "clipped"


db = duckdb.connect(config={"threads": 1, "memory_limit": "2GB"})
files = [
    Path(".cache/roof") / name
    for name in [
        "full-2022.gz",
        "full-2023.gz",
        "full-2024.gz",
        "sales.gz",
        "../dvf.csv.gz",
    ]
]
reserve = "--footprints" in sys.argv
older = "--older" in sys.argv
if reserve and not older:
    raise ValueError("Footprint reserve requires --older")
if older:
    if rural:
        raise ValueError("Use the original and replication caches")
    files.insert(0, Path(".cache/islands/sales.gz"))
for year, path in enumerate(files, 2021 if older else 2022):
    with path.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    if (
        year == 2021
        and digest != "e9d5b80087e3c58718d5d32ff4e6d7d193117f1d13da50dc61180c94d87b262a"
    ):
        raise ValueError("Unexpected 2021 archive")
    out = root / f"{digest}.parquet"
    if not out.exists():
        db.execute(f"""copy (select code_commune city,id_parcelle parcel,type_local kind,
        concat_ws(' ',adresse_numero,adresse_suffixe,adresse_nom_voie,code_postal,nom_commune) as address
        from read_csv('{path}',all_varchar=true,delim=',',quote='"',escape='"')
        where code_departement in {tuple(areas)} and type_local in ('Maison','Appartement')
        and adresse_numero is not null and adresse_nom_voie is not null and code_postal is not null and id_parcelle is not null)
        to '{out}.part' (format parquet)""")
        Path(str(out) + ".part").replace(out)
    print(year, digest, flush=True)
    db.execute(f"create view y{year} as from '{out}'")
# The earlier regional panel used 2024-25 and excluded 2022-23.
years = "from y2022 union all from y2023"
excluded = "from y2026"
if older:
    years = "from y2021 where left(city,2)='97'"
    excluded = " union all ".join(f"from y{i}" for i in range(2022, 2027))
elif replication:
    years += " union all from y2024 where left(city,2) != '97' union all from y2025 where left(city,2) != '97'"
elif not rural:
    years += " union all from y2024 union all from y2025"
homes = {
    p: (c, k, a)
    for c, p, k, a in db.execute(f"""
with sales as ({years}), excluded as ({excluded}),
clean as (select distinct * from sales
qualify min(address) over(partition by parcel)=max(address) over(partition by parcel)
and min(kind) over(partition by parcel)=max(kind) over(partition by parcel)
and min(parcel) over(partition by city,address)=max(parcel) over(partition by city,address))
from clean anti join excluded using(parcel) anti join excluded e using(city,address)""").fetchall()
}
print("unique", len(homes), flush=True)
with Path(".cache/research/flight.csv").open() as flight:
    towns = {r["code_insee"]: r for r in csv.DictReader(flight)}


def footprints(dep):
    geoms = []
    dates = []
    with gzip.open(root / f"building{dep}.gz") as f:
        for line in f:
            if not line.startswith(b'{"type":"Feature",'):
                continue
            m = re.search(rb'"created":\s*"([0-9-]+)"', line)
            dates.append(bool(m and m[1] < (b"2021-01-01" if esa else b"2019-01-01")))
            geoms.append(line.strip().removesuffix(b"]}").rstrip(b","))
    if len(geoms) < 10000:
        raise ValueError("Incomplete file")
    polys = shapely.from_geojson(geoms)
    valid = shapely.is_valid(polys)
    return shapely.STRtree(polys[valid]), np.array(dates)[valid]


output = Path(".cache/islands") if older else root
if reserve:
    output = Path(".cache/footprints")
    output.mkdir(exist_ok=True)
selected = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
for dep in selected or areas:
    if (older or esa) and not dep.startswith("97"):
        continue
    target = (esa_cache if esa else output) / f"test-{dep}.json"
    if esa:
        previous = json.loads((root / f"test-{dep}.json").read_text())
        used = {(r["city"], r["address"]) for r in previous}
    tree, old = footprints(dep)
    transform = Transformer.from_crs(
        4326,
        {"971": 5490, "972": 5490, "973": 2972, "974": 2975}.get(dep, 2154),
        always_xy=True,
    )

    def area(poly, transform=transform):
        return shapely.transform(poly, transform.transform, interleaved=False).area

    rows = []
    seen = set()
    with gzip.open(root / f"plot{dep}.gz") as f:
        for line in f:
            if (
                not line.startswith(b'{"type":"Feature",')
                or line.split(b'"', 8)[7].decode() not in homes
            ):
                continue
            item, _ = json.JSONDecoder().raw_decode(line.decode())
            parcel = item["id"]
            city, kind, address = homes[parcel]
            if (esa and (city, address) in used) or not city.startswith(dep):
                continue
            plot = shapely.geometry.shape(item["geometry"])
            if not plot.is_valid or not 60 < area(plot) < 5000:
                continue
            matches = [
                i
                for i in tree.query(plot, predicate="intersects")
                if area(plot.intersection(tree.geometries[i])) >= 20
            ]
            if len(matches) != 1:
                continue
            i = matches[0]
            roof = tree.geometries[i]
            if (
                (not old[i] and not reserve)
                or not plot.covers(roof)
                or not 40 <= area(roof) <= 1000
            ):
                continue
            pos = locate(dep, plot, roof) if old[i] else None
            if reserve:
                if pos or not roof.contains(roof.centroid):
                    continue
                lon, lat, method = roof.centroid.x, roof.centroid.y, "footprint"
            elif pos:
                lon, lat, method = pos
            else:
                continue
            if i in seen:
                raise ValueError("Repeated building")
            seen.add(i)
            pop = towns.get(city, {}).get("population")
            rows.append(
                {
                    "city": city,
                    "kind": kind,
                    "address": address,
                    "dep": dep,
                    "lat": lat,
                    "lon": lon,
                    "method": method,
                    "small": int(pop) < 2500 if pop else None,
                }
            )
    target.write_text(json.dumps(rows))
    print(dep, len(rows), hashlib.sha256(target.read_bytes()).hexdigest(), flush=True)
