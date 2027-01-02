"""São Paulo municipal polygon reference. Keep all row data local."""

from pathlib import Path
import json, time, sqlite3, re, shutil
from collections import Counter
from urllib.request import urlopen
from urllib.error import HTTPError
from shapely.geometry import shape
from shapely import from_wkb, STRtree
from pyproj import Transformer
from reference import digest
from rio import label

root = Path(".cache/sp")
root.mkdir(exist_ok=True, parents=True)
pins = json.loads(Path("bench/sp.sources.json").read_text())
for name, meta in pins.items():
    f = root / name
    if not f.exists():
        if (root / "STOP").exists() or shutil.disk_usage(root).free < 5_100_000_000:
            raise SystemExit("Download blocked")
        time.sleep(1.1)
        try:
            with urlopen(meta["url"], timeout=90) as r:
                data = r.read(meta["bytes"] + 1)
        except HTTPError as e:
            if e.code in (403, 429):
                (root / "STOP").write_text(str(e.code))
            raise
        if digest(data) != meta["sha256"]:
            raise ValueError("Release changed")
        f.write_bytes(data)
    if meta["license"] != "cc-zero" or digest(f.read_bytes()) != meta["sha256"]:
        raise ValueError("Unreviewed reference")


def features():
    d = json.loads((root / "corticos_2_2026.geojson").read_bytes())
    if not d["crs"]["properties"]["name"].endswith("::31983"):
        raise ValueError("Wrong CRS")
    for row in d["features"]:
        a = row["properties"]
        yield (
            "sehab",
            a["gid"],
            a["nome"],
            a["localizaca"],
            a["distrito_n"],
            None,
            shape(row["geometry"]),
        )
    con = sqlite3.connect(
        "file:.cache/sp/areas_contaminadas_e_reabilitadas.gpkg?mode=ro", uri=True
    )
    if con.execute("select srs_id from gpkg_geometry_columns").fetchall() != [(31983,)]:
        raise ValueError("Wrong CRS")
    for fid, addr, cep, b in con.execute(
        "select fid,tx_endereco_area_contaminada,cd_cep_area_contaminada,geom from area_contaminada_reabilitada order by fid"
    ):
        if b[:2] != b"GP":
            raise ValueError("Invalid GeoPackage")
        offset = 8 + (0, 32, 48, 48, 64)[(b[3] >> 1) & 7]
        yield "svma", fid, addr, None, None, str(cep), from_wkb(b[offset:])
    con.close()


tr = Transformer.from_crs(31983, 4326, always_xy=True)
stats = {k: Counter() for k in ["sehab", "svma"]}
candidates = []
polygons = []
for kind, fid, address, street, district, cep, geo in features():
    c = stats[kind]
    c["n"] += 1
    address = (address or "").strip()
    if "�" in address:
        c["encoding"] += 1
        continue
    if kind == "sehab":
        road = (street or "").strip()
        house = address[len(road) :].strip(" ,")
        valid = (
            road
            and address.upper().startswith(road.upper())
            and re.fullmatch(r"[1-9]\d{0,5}", house)
        )
    else:
        road, _, house = address.partition(",")
        house = house.strip()
        valid = re.fullmatch(r"[1-9]\d{0,5}", house) and not re.search(
            r"[/;]|\bKM\b", road.upper()
        )
    if not valid or len(label(road).split()) < 2:
        c["address"] += 1
        continue
    if not geo.is_valid or geo.is_empty or len(geo.geoms) != 1:
        c["geometry"] += 1
        continue
    poly = geo.geoms[0]
    center = poly.centroid
    if (
        poly.interiors
        or not poly.contains(center)
        or max(
            (x - center.x) ** 2 + (y - center.y) ** 2
            for x, y, *_ in poly.exterior.coords
        )
        > 2500
    ):
        c["extent"] += 1
        continue
    x, y = tr.transform(center.x, center.y)
    if not (-47 < x < -46.3 and -24.1 < y < -23.3):
        raise ValueError("Outside São Paulo")
    polygons.append(poly)
    candidates.append(
        dict(
            record=f"{kind}-{fid}",
            address=f"{road.strip()}, {house}, São Paulo - SP",
            district=district,
            postal_code=cep,
            code="3550308",
            state="SP",
            source=kind,
            kind=kind,
            latitude=round(y, 7),
            longitude=round(x, 7),
        )
    )
keys = Counter(label(r["address"]) for r in candidates)
# Keep every street and all intersecting footprints in a single partition.
groups = [label(r["address"].rsplit(", ", 2)[0]) for r in candidates]
parent = {g: g for g in groups}


def leader(g):
    while parent[g] != g:
        g = parent[g]
    return g


for i, j in zip(*STRtree(polygons).query(polygons, predicate="intersects")):
    a, b = sorted((leader(groups[i]), leader(groups[j])))
    parent[b] = a
panels = {"dev": [], "check": []}
for r in candidates:
    c = stats[r["kind"]]
    if keys[label(r["address"])] != 1:
        c["duplicate"] += 1
        continue
    group = leader(label(r["address"].rsplit(", ", 2)[0]))
    split = "check" if int(digest(("br-sp1:" + group).encode())[:2], 16) < 51 else "dev"
    panels[split].append(r)
    c[split] += 1
report = {"counts": stats}
for k, rows in panels.items():
    data = "".join(json.dumps(r, sort_keys=True) + "\n" for r in rows).encode()
    report[k] = digest(data)
    (root / (k + ".jsonl")).write_bytes(data)
print(report)
lock = Path("bench/sp.lock.json")
(root / "report.json").write_text(json.dumps(report, indent=2, sort_keys=True))
if not lock.exists() or report != json.loads(lock.read_text()):
    raise SystemExit("Review sample hashes")
