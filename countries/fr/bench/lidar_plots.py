"""Select closed evaluation plots without address search, returned coordinates or building IDs."""

import collections
import csv
import gzip
import hashlib
import json
import re
import sqlite3
import sys
from pathlib import Path

import duckdb
import shapely
from pyproj import Transformer

root = Path(".cache/roof")
loire = "--loire" in sys.argv
allier = "--allier" in sys.argv
if len({"--loire", "--allier", "--ain"}.intersection(sys.argv)) > 1:
    raise SystemExit("Select one department")
craig = loire or allier or "--ain" in sys.argv
dep = "42" if loire else "03" if allier else "01" if craig else "69"
work = Path(
    ".cache/loire"
    if loire
    else ".cache/allier"
    if allier
    else ".cache/ain"
    if craig
    else ".cache/lidar"
)
work.mkdir(exist_ok=True)
db = duckdb.connect(config={"threads": 1, "memory_limit": "2GB"})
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
    out = work / (digest + ".parquet")
    if not out.exists():
        db.execute(f"""copy (select code_commune city,id_parcelle parcel,type_local as kind,
    concat_ws(' ',adresse_numero,adresse_suffixe,adresse_nom_voie,code_postal,nom_commune) as address
    from read_csv('{path}',all_varchar=true,delim=',',quote='"',escape='"')
    where code_departement='{dep}' and type_local in ('Maison','Appartement')
    and adresse_numero is not null and adresse_nom_voie is not null and code_postal is not null and id_parcelle is not null)
    to '{out}.part' (format parquet)""")
        Path(str(out) + ".part").replace(out)
    db.execute(f"create view y{year} as from '{out}'")
homes = {
    p: {"city": c, "kind": k, "address": a, "dep": dep}
    for c, p, k, a in db.execute("""
with sales as (from y2022 union all from y2023 union all from y2024),
excluded as (from y2025 union all from y2026),
clean as (select distinct * from sales
qualify min(address) over(partition by parcel)=max(address) over(partition by parcel)
and min(kind) over(partition by parcel)=max(kind) over(partition by parcel)
and min(parcel) over(partition by city,address)=max(parcel) over(partition by city,address))
from clean anti join excluded using(parcel) anti join excluded e using(city,address)""").fetchall()
}
print("Unique", len(homes), flush=True)
grid = Transformer.from_crs(4326, 2154 if craig else 3946, always_xy=True)
if craig:
    if not (loire or allier):
        with Path(".cache/research/flight.csv").open() as f:
            small = {
                r["code_insee"]
                for r in csv.DictReader(f)
                if r["population"] and 0 < int(r["population"]) < 2500
            }
        homes = {p: r for p, r in homes.items() if r["city"] in small}
    tiles = {}
    with sqlite3.connect("file:.cache/ain/tiles.gpkg?mode=ro", uri=True) as db_tiles:
        for name, folder in db_tiles.execute("select dalle,dossier from Semis_classe"):
            x, y = (int(v) * 100 for v in name.split("-"))
            tiles[x, y - 500] = {
                "nom": name,
                "x_min": x,
                "y_min": y - 500,
                "campagne_releve": "CRAIG LiDARAURA 2021",
                "url": "https://drive.opendata.craig.fr/public.php/webdav/altimetrie/2021_lidar/"
                + folder
                + "/"
                + name
                + ".laz",
            }
else:
    tiles = {
        (p["x_min"], p["y_min"]): p
        for p in [
            x["properties"] for x in json.load((root / "tiles.json").open())["features"]
        ]
    }
groups = collections.defaultdict(list)
with gzip.open(work / "cad.gz" if craig else root / "cad.json.gz") as f:
    for line in f:
        if not line.startswith(b'{"type":"Feature",'):
            continue
        if line.split(b'"', 8)[7].decode() not in homes:
            continue
        item, _ = json.JSONDecoder().raw_decode(line.decode())
        plot = shapely.transform(
            shapely.geometry.shape(item["geometry"]), grid.transform, interleaved=False
        )
        if not plot.is_valid or not 60 < plot.area < 5000:
            continue
        a, b, c, d = plot.bounds
        i, j = int(a // 500) * 500, int(b // 500) * 500
        if (i, j) not in tiles or min(a - i, b - j, i + 500 - c, j + 500 - d) < 2:
            continue
        row = homes[item["id"]]
        if loire:
            row["hard"] = int(row["address"].split()[0]) >= 5000 or bool(
                re.search(
                    r"\b(LOT|RES|HAM|DOM|CITE|LD)\b", row["address"], re.IGNORECASE
                )
            )
        groups[i, j].append(dict(**row, wkb=plot.wkb_hex))


def rank(k):
    rows = groups[k]
    if loire:
        return (
            -sum(r["hard"] for r in rows),
            -sum(r["kind"] == "Maison" for r in rows),
            -len(rows),
            k,
        )
    return -len(rows), k


ordered = sorted(groups, key=rank)
print(
    "tiles",
    len(ordered),
    sum(map(len, groups.values())),
    [sum(len(groups[k]) for k in ordered[:n]) for n in (10, 50, 100, 200)],
)
(work / "plan.json").write_text(
    json.dumps([{"tile": tiles[k], "rows": groups[k]} for k in ordered])
)
