"""Extract single-address Munich buildings from a locked BVV CityGML tile."""

import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
from pyproj import Transformer
from shapely import Polygon, union_all

SHA = json.loads((Path(__file__).resolve().parents[1] / "munich.json").read_text())[
    "sha256"
]
crs = Transformer.from_crs(25832, 4326, always_xy=True)


def ring(node):
    values = list(map(float, node.findtext(".//{*}posList").split()))
    if len(values) % 3 or len(values) < 12 or values[:2] != values[-3:-1]:
        raise ValueError("Invalid ring")
    return list(zip(values[::3], values[1::3], strict=True))


def footprint(building):
    shapes = []
    for poly in building.findall(".//{*}GroundSurface//{*}Polygon"):
        p = Polygon(
            ring(poly.find("{*}exterior")),
            [ring(i) for i in poly.findall("{*}interior")],
        )
        if p.is_empty or not p.is_valid:
            return None
        shapes.append(p)
    merged = union_all(shapes)
    if merged.geom_type != "Polygon" or merged.is_empty:
        return None
    pt = merged.representative_point()
    return pt if merged.contains(pt) else None


def extract(b, counts):
    counts["buildings"] += 1
    addresses = b.findall(".//{*}ThoroughfareName")
    if not addresses:
        counts["no_address"] += 1
        return
    if (
        len(addresses) != 1
        or b.findtext(".//{*}LocalityName") != "München"
        or b.findtext("./*[@name='Gemeindeschluessel']/{*}value") != "09162000"
    ):
        counts["multiple_or_other_town"] += 1
        return
    match = re.fullmatch(
        r"([^,;]+?) ([1-9][0-9]{0,3})([a-zA-Z]?)", addresses[0].text or ""
    )
    if not match:
        counts["other_format"] += 1
        return
    pt = footprint(b)
    if pt is None:
        counts["geometry"] += 1
        return
    lon, lat = crs.transform(pt.x, pt.y)
    if not (11.4 < lon < 11.8 and 48 < lat < 48.3):
        raise ValueError("Unexpected extent")
    street, house, suffix = match.groups()
    oid = b.attrib["{http://www.opengis.net/gml}id"]
    return {
        "state": "BY",
        "oid": "LOD2-" + oid,
        "municipality": "München",
        "locality": "München",
        "plz": None,
        "street": street,
        "house": house,
        "suffix": suffix,
        "quality": "G",
        "lat": lat,
        "lon": lon,
    }


def main(path):
    with open(path, "rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != SHA:
            raise ValueError("Unexpected tile")
    counts = Counter()
    rows = []
    checked = False
    for _, b in ET.iterparse(path):
        if b.tag.endswith("}Envelope") and not checked:
            if (
                b.get("srsName") != "urn:adv:crs:ETRS89_UTM32*DE_DHHN2016_NH"
                or b.get("srsDimension") != "3"
            ):
                raise ValueError("Unexpected CRS")
            checked = True
        if b.tag.endswith("}Building"):
            if not checked:
                raise ValueError("Missing CRS")
            row = extract(b, counts)
            if row:
                rows.append(row)
            b.clear()
    keys = Counter((r["street"], r["house"], r["suffix"].lower()) for r in rows)
    unique = [
        r for r in rows if keys[r["street"], r["house"], r["suffix"].lower()] == 1
    ]
    counts["duplicate"] = len(rows) - len(unique)
    counts["accepted"] = len(unique)
    if not unique or len({r["oid"] for r in unique}) != len(unique):
        raise ValueError("No rows or repeated building ID")
    table = pa.Table.from_pylist(unique)
    table = table.set_column(
        table.schema.get_field_index("plz"),
        "plz",
        pa.nulls(len(unique), type=pa.string()),
    )
    pq.write_table(table, Path(".cache/munich.parquet"))
    print(dict(counts))


if __name__ == "__main__":
    main(sys.argv[1])
