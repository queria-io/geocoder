"""Recover missing parcel fields from the same pinned WLIP release."""

import csv
import hashlib
import re

import pyproj
import shapefile
import shapely as sh

from download import root
from open_points import project
from wibulk import fetch, register


PINS = {
    "55031": "3fe5158b8ff0d2555789fa311860c5037839a81e8de59eb5ec4e9d26585ce6a5",
    "55037": "1ae733cf81de0fa1b1a5c968bc06149e20f4a7658b50dc130367a886b77ea5dc",
    "55053": "88ade938191479e46a5c5782abd4d8a75d672c094cc76ab222f9f9a747ed5b1d",
    "55081": "240a5952d62f41ece3ee2c66cecc0bd9f08f73db57b1c09afc2b6a694baa8839",
}


def merge(db, codes):
    paths = []
    for code in codes:
        path = root / f"wi12-{code}-gaps.csv"
        if hashlib.sha256(path.read_bytes()).hexdigest() != PINS[code]:
            raise ValueError("Unreviewed WLIP supplement")
        paths.append(str(path))
    db.read_csv(paths, header=True, all_varchar=True).create_view("supplement")
    db.execute("""create temp table extended as select *,false as recovered from points
        union all by name select * replace(lat::double as lat,lng::double as lng),true as recovered from supplement""")
    db.execute("create or replace temp view points as select * from extended")


SITUS = {"55031": "98cb2306e7e773506763c5389186dc26d02860c1d58787874f349a4028557a1a"}


def site_name(a):
    """Read only the street part when the full site address repeats ADDNUM."""
    number = str(a["ADDNUM"] or "")
    line = " ".join((a["SITEADRESS"] or "").upper().split())
    head, _, street = line.partition(" ")
    if (
        head == number
        and number.isdigit()
        and not a["ADDNUMPREF"]
        and re.fullmatch(r"[A-Z0-9 .'-]+", street)
        and not re.search(r"\b(APT|UNIT|SUITE|STE|BLDG|LOT)\b", street)
    ):
        return street
    return None


def extract(code):
    key = register(code)
    dest = root / (key + "-gaps.csv")
    names = root / (key + "-situs.csv")
    if dest.exists() and (code not in SITUS or names.exists()):
        if hashlib.sha256(dest.read_bytes()).hexdigest() != PINS[code]:
            raise ValueError("Unreviewed WLIP supplement")
        return
    crs = pyproj.CRS.from_wkt((root / (key + ".prj")).read_text())
    inverse = pyproj.Transformer.from_crs(crs, 4326, always_xy=True)
    with (
        shapefile.Reader(
            shp=str(root / (key + ".shp")), shx=str(root / (key + ".shx"))
        ) as reader,
        dest.with_suffix(".tmp").open("w") as out,
    ):
        w = csv.writer(out, lineterminator="\n")
        w.writerow("id house street county city zip lng lat placement provider".split())
        aliases = []
        for row in fetch(key, [], situs=code in SITUS):
            a = row["attributes"]
            if code in SITUS and (name := site_name(a)):
                aliases.append(
                    (f"LOCAL:{key}:1200:{a['OBJECTID']}", name, "WLIP V12 SITEADRESS")
                )
            if a["LONGITUDE"] and a["LATITUDE"] and a["ZIPCODE"]:
                continue
            interior = not (a["LONGITUDE"] and a["LATITUDE"])
            if interior:
                shape = reader.shape(a["OBJECTID"] - 1)
                if not shape.shapeType:
                    continue
                parcel = sh.geometry.shape(shape.__geo_interface__)
                if (
                    parcel.geom_type != "Polygon"
                    or not parcel.is_valid
                    or parcel.is_empty
                ):
                    continue
                p = parcel.representative_point()
                a["LONGITUDE"], a["LATITUDE"] = inverse.transform(p.x, p.y)
            site = project(key, row, town_only=True)
            if site:
                if interior:
                    site = (
                        *site[:8],
                        "Parcel interior address point",
                        site[9] + " (polygon interior)",
                    )
                w.writerow(site)
    if code in SITUS:
        with names.with_suffix(".tmp").open("w") as out:
            csv.writer(out, lineterminator="\n").writerows(aliases)
        names.with_suffix(".tmp").replace(names)
    dest.with_suffix(".tmp").replace(dest)
    print(code, hashlib.sha256(dest.read_bytes()).hexdigest())


if __name__ == "__main__":
    from footprint import CODES

    for code in CODES:
        extract(code)
