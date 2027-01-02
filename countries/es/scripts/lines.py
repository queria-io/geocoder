"""Derive line samples offline from INE sections and the Andalusian road layer."""

import csv
from pathlib import Path
import subprocess
import numpy as np
import shapely as sh
from pyproj import Transformer

root = Path(".cache/ine")
to_grid = Transformer.from_crs(4258, 25830, always_xy=True)
to_geo = Transformer.from_crs(25830, 4326, always_xy=True)


def shapes():
    with subprocess.Popen(
        [
            "/usr/bin/python3",
            "scripts/section_shapes.py",
            root / "SECC_CE_20260101.shp",
        ],
        text=True,
        stdout=subprocess.PIPE,
    ) as proc:
        features = {
            code: sh.from_wkb(bytes.fromhex(hex_wkb))
            for code, hex_wkb in (line.split() for line in proc.stdout)
        }
        if proc.wait() or len(features) != 36669:
            raise ValueError("Missing census shapes")
    return features


def samples(lines):
    """Choose the nearest point on a line to its envelope centre."""
    # A clip can yield both isolated tangencies and lines. Never sample a tangency.
    mixed = sh.get_type_id(lines) == 7
    if mixed.any():
        lines = lines.copy()
        lines[mixed] = sh.line_merge(lines[mixed])
    xmin, ymin, xmax, ymax = sh.bounds(lines).T
    mid = sh.points((xmin + xmax) / 2, (ymin + ymax) / 2, handle_nan="skip")
    nearest = sh.get_point(sh.shortest_line(lines, mid), 0)
    x, y = sh.get_x(nearest), sh.get_y(nearest)
    radius = np.ceil(
        np.hypot(np.maximum(x - xmin, xmax - x), np.maximum(y - ymin, ymax - y))
    )
    lon, lat = to_geo.transform(x, y)
    for i in np.flatnonzero((radius <= 1000) & (sh.length(lines) > 0)):
        yield i, round(lat[i] * 1e6), round(lon[i] * 1e6), int(radius[i])


def borders(db, features):
    rows = db.sql(Path("models/borders.sql").read_text()).fetchall()

    pairs = {}
    for row, one, two, other in rows:
        pairs.setdefault((one, two), []).append((row, other))
    a = np.array([features[s] for s, t in pairs])
    b = np.array([features[t] for s, t in pairs])
    # A shared boundary can suggest a street, but is not a road survey.
    shared = sh.intersection(sh.boundary(a), sh.boundary(b))
    with (root / "borders.csv").open("w") as f:
        out = csv.writer(f)
        out.writerow(["tram", "lat", "lon", "radius", "opposite", "neighbor"])
        keys = list(pairs)
        for i, lat, lon, radius in samples(shared):
            key = keys[i]
            for subject, opposite in pairs[key]:
                out.writerow([subject, lat, lon, radius, opposite, key[1]])


def roads(db, features):
    # One municipality and a single road per full INE street code.
    db.sql("""create or replace temp table axes as
      select ine_via,id_vial,geometry_wkb,nom_via from '.cache/cdau/*.parquet'
      where regexp_full_match(ine_via,'[0-9]{10}') and left(ine_via,5)=ine_mun and geometry_wkb is not null
      qualify count(*) over (partition by ine_via)=1""")
    with (root / "roads.csv").open("w") as f:
        out = csv.writer(f)
        out.writerow(["code", "cusec", "lat", "lon", "radius", "id_vial"])
        for province in ("04", "11", "14", "18", "21", "23", "29", "41"):
            rows = db.sql(f"""with areas as (
                select distinct ine_mun||cvia code,ine_mun||dist||secc cusec from src_tram
                where left(ine_mun,2)='{province}' and tinum in ('1','2'))
                select code,cusec,id_vial,geometry_wkb from areas join axes on code=ine_via
                join src_sections using(cusec) join src_vias v on code=v.ine_mun||v.cvia where norm(axes.nom_via)=norm(v.nvia)""").fetchall()
            if not rows:
                continue
            codes, cells, ids, wkb = zip(*rows)
            lines = sh.transform(sh.from_wkb(wkb), to_grid.transform, interleaved=False)
            polys = np.array([features[c] for c in cells])
            clipped = sh.intersection(lines, polys)
            for i, lat, lon, radius in samples(clipped):
                out.writerow([codes[i], cells[i], lat, lon, radius, ids[i]])
