"""Council asset inputs only. Never read the benchmark or assign UPRNs."""

from collections import defaultdict
import json
import math
import re
from pathlib import Path
import unicodedata

import duckdb
import openpyxl
from pyproj import Transformer
import pyarrow as pa
from shapely.geometry import Polygon
from listings import FILES, acquire

manifest = json.loads(Path("scripts/estates.json").read_text())
FILES.update(manifest)
transform = Transformer.from_crs(27700, 4326, always_xy=True, allow_ballpark=False)


def clean(v):
    return " ".join(
        unicodedata.normalize("NFKC", v or "")
        .upper()
        .replace("’", "")
        .replace("'", "")
        .replace(".", "")
        .split()
    )


def bristol():
    seen = set()
    for file in manifest:
        if not file.startswith("ownership-"):
            continue
        data = json.loads(acquire(file).read_bytes())
        assert data["spatialReference"]["wkid"] == 27700
        for item in data["features"]:
            fields = item["attributes"]
            oid = fields["OBJECTID"]
            if oid in seen:
                raise ValueError("Repeated parcel ID")
            seen.add(oid)
            parts = [
                clean(x) for x in fields["ADDRESS"].strip().splitlines() if x.strip()
            ]
            rings = (item.get("geometry") or {}).get("rings", [])
            if len(rings) != 1:
                continue
            polygon = Polygon(rings[0])
            if (
                not polygon.is_valid
                or not 30 <= polygon.area <= 1200
                or not polygon.contains(polygon.centroid)
            ):
                continue
            x, y = polygon.centroid.coords[0]
            if not (350000 < x < 365000 and 166000 < y < 183000):
                continue
            radius = max(math.hypot(u - x, v - y) for u, v in rings[0])
            if radius > 30:
                continue
            lon, lat = transform.transform(x, y, errcheck=True)
            yield parts, "BRISTOL", file, oid, lat, lon, math.ceil(radius)
    assert len(seen) == 29676


def nottingham():
    # Use Combined Data and Sub Function only. Exclude the restricted reference.
    file = "assets.xlsx"
    book = openpyxl.load_workbook(acquire(file), read_only=True, data_only=True)
    rows = book.worksheets[0].iter_rows(min_col=3, max_col=5, values_only=True)
    assert next(rows)[::2] == ("Combined Data", "Sub Function")
    for idx, (text, _, category) in enumerate(rows, 2):
        if category != "Residential / Dwelling" or not text:
            continue
        yield (
            [clean(x) for x in text.split(",")],
            "NOTTINGHAM",
            file,
            idx,
            None,
            None,
            0,
        )
    book.close()


def completions(groups):
    # Only council-supplied completion points. Do not infer a UPRN or a plot
    # position from the street number.
    name = "east-0.json"
    data = json.loads(acquire(name).read_bytes())
    assert data["spatialReference"]["wkid"] == 27700 and len(data["features"]) == 751
    places = set()
    for feature in data["features"]:
        a = feature["attributes"]
        if a["Gross_Completions_in_period"] != 1 or a["Total_Units_Permitted"] != 1:
            continue
        parish = clean(a["Parish"])
        address = clean(a["Address"]).replace(",", " ")
        m = re.fullmatch(
            r"(\d+[A-Z]? [A-Z][A-Z -]+) ((?:IP|NR)\d{1,2} *\d[ABD-HJLNP-UW-Z]{2})",
            " ".join(address.split()),
        )
        if (
            not m
            or not parish
            or not re.search(r" " + re.escape(parish) + r"(?: |$)", m[1])
        ):
            continue
        if re.search(
            r"\b(?:PLOT|LAND|REAR|ADJACENT|FORMER|GARAGE|SITE|TO|AND)\b", m[1]
        ):
            continue
        geom = feature.get("geometry")
        if not geom:
            continue
        lon, lat = transform.transform(geom["x"], geom["y"], errcheck=True)
        k = m[1]
        places.add(parish)
        groups[k].append(
            dict(
                k=k,
                pc=m[2].replace(" ", ""),
                file=name,
                origin=a["FID"],
                lat=lat,
                lon=lon,
                radius=0,
            )
        )
    Path("src/estate-parishes.generated.ts").write_text(
        "export default " + json.dumps(sorted(places)) + ";\n"
    )


def main():
    groups = defaultdict(list)
    for source in (bristol, nottingham):
        for parts, city, file, oid, lat, lon, radius in source():
            if not 3 <= len(parts) <= 6:
                continue
            pc = parts.pop().replace(" ", "")
            if (
                city == "NOTTINGHAM"
                and len(parts) >= 3
                and re.fullmatch(r"\d+[A-Z]?", parts[0])
            ):
                parts = [parts[0] + " " + parts[1], *parts[2:]]
            if (
                not re.fullmatch(
                    ("BS" if city == "BRISTOL" else "NG")
                    + r"\d{1,2}\d[ABD-HJLNP-UW-Z]{2}",
                    pc,
                )
                or parts[-1] != city
            ):
                continue
            if not all(re.fullmatch("[A-Z0-9 /-]+", x) for x in parts):
                continue
            if not re.fullmatch(
                r"(?:\d+[A-Z]? [A-Z][A-Z -]*|FLAT [A-Z0-9]+(?: [A-Z][A-Z -]*)?)",
                parts[0],
            ):
                continue
            if any(
                re.search(
                    r"\b(?:GARAGE|PARKING|LAND AT|SITE AT|PLOT|FORMER|STORES)\b", x
                )
                for x in parts
            ):
                continue
            k = ", ".join(parts)
            row = dict(
                k=k, pc=pc, file=file, origin=oid, lat=lat, lon=lon, radius=radius
            )
            groups[k].append(row)
            # Only shorten a three-part numbered address with a single alphabetic district.
            if (
                len(parts) == 3
                and re.match(r"^\d", parts[0])
                and re.fullmatch("[A-Z][A-Z -]*", parts[1])
            ):
                groups[parts[0] + ", " + city].append(row)
    completions(groups)
    records = []
    for key, group in groups.items():
        if len(group) != 1:
            continue
        row = group[0]
        records.append(dict(row, k=key, label=row["k"]))
    db = duckdb.connect(config={"threads": 2, "memory_limit": "1GB"})
    db.register("labels", pa.Table.from_pylist(records))
    db.execute("""copy (
 select l.* exclude(lat,lon),coalesce(l.lat,e.latitude) as latitude,coalesce(l.lon,e.longitude) as longitude,e.member,e.record,e.pqi
 from labels l join '.cache/entries.parquet' e on e.k='P:'||l.pc
 where (e.district='England' or starts_with(e.district,'E')) and
 (l.lat is null or pow((l.lat-e.latitude)*111200,2)+pow((l.lon-e.longitude)*69400,2)<=250000)
 order by l.k) to '.cache/estates.parquet' (format parquet,compression zstd)""")
    print(
        db.sql(
            """select split_part(file,'-',1),count(*),count(distinct origin),countif(k=label),countif(starts_with(k,'FLAT ')) from '.cache/estates.parquet' group by 1"""
        ).fetchall()
    )


if __name__ == "__main__":
    main()
