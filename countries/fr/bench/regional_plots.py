"""Select closed evaluation plots without address search, returned coordinates or building IDs."""

import csv
import gzip
import hashlib
import json
import re
import sys
from pathlib import Path

import duckdb
import numpy as np
import shapely
from pyproj import Transformer

root = Path(".cache/roof")
work = Path(".cache/panel")
work.mkdir(exist_ok=True)
db = duckdb.connect(config={"threads": 1, "memory_limit": "2GB"})
brest = sys.argv[1:] == ["29"]
regions = "('29')" if brest else "('08','53','61','974','971')"
for year, name in [
    (2022, "full-2022.gz"),
    (2023, "full-2023.gz"),
    (2024, "full-2024.gz"),
    (2025, "sales.gz"),
    (2026, "../dvf.csv.gz"),
]:
    path = root / name
    with path.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    print(year, digest, flush=True)
    out = work / (("brest-" if brest else "") + digest + ".parquet")
    if not out.exists():
        db.execute(f"""copy (select code_commune city,id_parcelle parcel,type_local as kind,
    concat_ws(' ',adresse_numero,adresse_suffixe,adresse_nom_voie,code_postal,nom_commune) as address
    from read_csv('{path}',all_varchar=true,delim=',',quote='"',escape='"')
    where code_departement in {regions} and type_local in ('Maison','Appartement')
    and adresse_numero is not null and adresse_nom_voie is not null and code_postal is not null and id_parcelle is not null)
    to '{out}.part' (format parquet)""")
        Path(str(out) + ".part").replace(out)
    db.execute(f"create view y{year} as from '{out}'")
sales = "from y2024 union all from y2025"
excluded = "from y2022 union all from y2023 union all from y2026"
if brest:
    sales = "from y2022 union all from y2023 union all " + sales
    excluded = "from y2026"
homes = {
    p: dict(city=c, kind=k, address=a, dep=c[:3] if c.startswith("97") else c[:2])
    for c, p, k, a in db.execute(f"""
with sales as ({sales}),
excluded as ({excluded}),
clean as (select distinct * from sales
qualify min(address) over(partition by parcel)=max(address) over(partition by parcel)
and min(kind) over(partition by parcel)=max(kind) over(partition by parcel)
and min(parcel) over(partition by city,address)=max(parcel) over(partition by city,address))
from clean anti join excluded using(parcel) anti join excluded e using(city,address)""").fetchall()
}
print("Unique", len(homes), flush=True)


towns = {
    r["code_insee"]: r
    for r in csv.DictReader(Path(".cache/research/flight.csv").open())
}


def buildings(dep, date):

    path = work / f"{date}{dep}.gz"
    current = date.startswith("2026")
    geoms = []
    dates = []
    with gzip.open(path) as f:
        for line in f:
            if not line.startswith(b'{"type":"Feature",'):
                continue
            if current:
                # Keep the date of initial entry, never the revision date.
                match = re.search(rb'"created":\s*"([0-9-]+)"', line)
                dates.append(bool(match and match[1] > b"2023-07-01"))
            geoms.append(line.strip().removesuffix(b"]}").rstrip(b","))
    polys = shapely.from_geojson(geoms)
    if len(polys) < 10000:
        raise ValueError("Incomplete file")
    valid = shapely.is_valid(polys)
    return shapely.STRtree(polys[valid]), np.array(dates)[valid] if current else None


for dep in sys.argv[1:]:
    if brest:
        root = Path(".cache/brest")
        count = json.loads((root / "count.json").read_text())["count"]
        features = [
            x
            for i in range(0, count, 2000)
            for x in json.loads((root / f"{i}.json").read_text())["features"]
        ]
        expected = set(json.loads((root / "ids.json").read_text())["objectIds"])
        if (
            len(features) != count
            or {x["properties"]["OBJECTID"] for x in features} != expected
        ):
            raise ValueError("Missing roof")
        features = list({x["properties"]["OBJECTID"]: x for x in features}.values())
        polys = shapely.from_geojson(
            [json.dumps(x["geometry"]) for x in features if x["geometry"]]
        )
        now = shapely.STRtree(polys[shapely.is_valid(polys)])
        del features
    else:
        old, _ = buildings(dep, "2023-07-01")
        now, recent = buildings(dep, "2026-06-01")
    grid = Transformer.from_crs(
        4326, {"971": 5490, "974": 2975}.get(dep, 2154), always_xy=True
    )

    def project(poly):
        return shapely.transform(poly, grid.transform, interleaved=False)

    sets = {"dev": [], "check": []}
    with gzip.open(work / f"cad{dep}.gz") as f:
        for line in f:
            if (
                not line.startswith(b'{"type":"Feature",')
                or line.split(b'"', 8)[7].decode() not in homes
            ):
                continue
            item, _ = json.JSONDecoder().raw_decode(line.decode())
            row = homes[item["id"]]
            plot = shapely.geometry.shape(item["geometry"])
            if not plot.is_valid or not 60 < project(plot).area < 5000:
                continue
            if brest:
                pieces = now.geometries[now.query(plot, predicate="intersects")]
                union = shapely.union_all(pieces)
                components = [
                    p
                    for p in shapely.get_parts(union)
                    if project(plot.intersection(p)).area >= 20
                ]
                if len(components) != 1:
                    continue
                shape = components[0]
                if (
                    project(shape).area < 40
                    or not shape.contains(shape.centroid)
                    or not plot.contains(shape.centroid)
                ):
                    continue
                ratio = shape.intersection(plot).area / shape.area
                if ratio < 0.95:
                    continue
                sets["check"].append(
                    dict(
                        **row, isolated=True, lon=shape.centroid.x, lat=shape.centroid.y
                    )
                )
                continue
            candidates = [
                i
                for i in now.query(plot, predicate="intersects")
                if project(plot.intersection(now.geometries[i])).area >= 20
            ]
            if len(candidates) != 1:
                continue
            i = candidates[0]
            shape = now.geometries[i]
            if (
                project(shape).area < 40
                or not plot.covers(shape)
                or not shape.contains(shape.centroid)
            ):
                continue
            fresh = bool(recent[i] and not len(old.query(plot, predicate="intersects")))
            town = towns.get(row["city"], {})
            split = hashlib.sha256(("fr1/" + row["city"]).encode()).hexdigest()[0]
            sets["check" if split < "3" else "dev"].append(
                dict(
                    **row,
                    small=int(town.get("population") or 99999) < 2500,
                    fresh=fresh,
                    lon=shape.centroid.x,
                    lat=shape.centroid.y,
                )
            )
    for key, rows in sets.items():
        out = work / f"{dep}-{key}.json"
        out.write_text(json.dumps(rows))
        print(
            dep,
            key,
            len(rows),
            sum(x.get("fresh", False) for x in rows),
            hashlib.sha256(out.read_bytes()).hexdigest(),
            flush=True,
        )
