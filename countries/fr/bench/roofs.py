"""Closed Lyon roof diagnostic. Do not read transaction coordinates."""

import collections
import gzip
import hashlib
import json
from pathlib import Path

import duckdb
import pyogrio
import shapely
from pyproj import Transformer

root = Path(".cache/roof")
for name in ["sales.gz", "cad.json.gz", "lyon.zip"]:
    with (root / name).open("rb") as f:
        print(name, hashlib.file_digest(f, "sha256").hexdigest(), flush=True)
db = duckdb.connect(config={"memory_limit": "3GB", "threads": 2})
db.execute("""create macro homes(file) as table
 select code_commune city,id_parcelle parcel,type_local as kind,
 concat_ws(' ',adresse_numero,adresse_suffixe,adresse_nom_voie,code_postal,nom_commune) as address
 from read_csv(file,all_varchar=true,delim=',',quote='"',escape='"')
 where code_departement='69' and type_local in ('Maison','Appartement')
 and adresse_numero is not null and adresse_nom_voie is not null and code_postal is not null and id_parcelle is not null;
 create temp table excluded as from homes('.cache/dvf.csv.gz');
 create temp table unique_homes as select distinct * from homes('.cache/roof/sales.gz')
 qualify min(address) over(partition by parcel)=max(address) over(partition by parcel)
 and min(kind) over(partition by parcel)=max(kind) over(partition by parcel)
 and min(parcel) over(partition by city,address)=max(parcel) over(partition by city,address)""")
homes = {
    p: (c, k, a)
    for c, p, k, a in db.execute("""from unique_homes anti join excluded using(parcel)
anti join excluded e using(city,address) order by sha256('roof1/'||parcel)""").fetchall()
}
print("eligible", len(homes), flush=True)
_, _, wkb, cols = pyogrio.raw.read(root / "lyon.zip", columns=["parcelle"])
shapes = shapely.force_2d(shapely.from_wkb(wkb))
significant = shapely.is_valid(shapes) & (shapely.area(shapes) >= 20)
shapes = shapes[significant]
ids = cols[0][significant]
tree = shapely.STRtree(shapes)
to_grid = Transformer.from_crs(4326, 2154, always_xy=True)
to_world = Transformer.from_crs(2154, 4326, always_xy=True)
points = {}
counts = collections.Counter()
with gzip.open(root / "cad.json.gz") as f:
    for line in f:
        if not line.startswith(b'{"type":"Feature",'):
            continue
        if line.split(b'"', 8)[7].decode() not in homes:
            continue
        item, end = json.JSONDecoder().raw_decode(line.decode())
        if line.decode()[end:].strip() not in ("", ",", "]}"):
            raise ValueError("Unexpected parcel delimiters")
        p = item["id"]
        if p not in homes:
            continue
        plot = shapely.transform(
            shapely.geometry.shape(item["geometry"]),
            to_grid.transform,
            interleaved=False,
        )
        if not plot.is_valid:
            continue
        matches = [
            i
            for i in tree.query(plot, predicate="intersects")
            if shapes[i].intersection(plot).area >= 20
        ]
        if len(matches) != 1:
            counts["multiple" if matches else "none"] += 1
            continue
        i = matches[0]
        roof = shapes[i]
        if (
            ids[i] != p
            or roof.area < 40
            or roof.intersection(plot).area < 0.95 * roof.area
            or not roof.contains(roof.centroid)
        ):
            counts["geometry_or_id"] += 1
            continue
        points[p] = to_world.transform(roof.centroid.x, roof.centroid.y)
print(counts, len(points))
for name, check in [("roof-dev", False), ("roof-check", True)]:
    rows = []
    for p, (city, kind, address) in homes.items():
        if (
            p not in points
            or (hashlib.sha256(("fr1/" + city).encode()).hexdigest()[0] < "3") != check
        ):
            continue
        lon, lat = points[p]
        rows.append(
            dict(dep="69", city=city, kind=kind, address=address, lon=lon, lat=lat)
        )
    out = Path(".cache/" + name + ".json")
    out.write_text(json.dumps(rows))
    print(
        name,
        len(rows),
        len(set(x["city"] for x in rows)),
        collections.Counter(x["kind"] for x in rows),
        hashlib.sha256(out.read_bytes()).hexdigest(),
    )
