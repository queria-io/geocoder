"""Extract explicitly addressed Munich buildings from locked BVV CityGML tiles."""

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

SOURCE = json.loads((Path(__file__).resolve().parents[1] / "munich.json").read_text())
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


def parse_labels(text):
    """A semicolon starts another street. Only commas inherit a street."""
    labels = []
    for part in text.split(";"):
        street, sep, numbers = part.strip().rpartition(" ")
        if not sep or not street or "," in street:
            return []
        for number in numbers.split(","):
            m = re.fullmatch(r"([1-9][0-9]{0,3})([a-zA-Z]?)", number)
            if not m:
                return []
            labels.append((street, *m.groups()))
    return labels


def extract(b, counts, prefix="LOD2-"):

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
    labels = parse_labels(addresses[0].text or "")
    if not labels:
        counts["other_format"] += 1
        return
    pt = footprint(b)
    if pt is None:
        counts["geometry"] += 1
        return
    lon, lat = crs.transform(pt.x, pt.y)
    if not (11.4 < lon < 11.8 and 48 < lat < 48.3):
        raise ValueError("Unexpected extent")
    oid = b.attrib["{http://www.opengis.net/gml}id"]
    return [
        {
            "state": "BY",
            "oid": prefix + oid + (f":multi:{i}" if len(labels) > 1 else ""),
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
        for i, (street, house, suffix) in enumerate(labels, 1)
    ]


def read_tile(path, meta, prefix):

    with open(path, "rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != meta["sha256"]:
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
            rows.extend(extract(b, counts, prefix) or [])
            b.clear()
    print(prefix, dict(counts), "labels", len(rows))
    return rows


def address_key(r):
    street = (
        r["street"]
        .lower()
        .replace("ß", "ss")
        .replace("ä", "ae")
        .replace("ö", "oe")
        .replace("ü", "ue")
    )
    street = re.sub("[^a-z0-9]", "", street)
    street = re.sub("str$", "strasse", street)
    street = re.sub("pl$", "platz", street)
    return street, r["house"], r["suffix"].lower()


def select_unique(rows):
    # Preserve unambiguous single-address results before accepting new keys.
    singles = Counter(address_key(r) for r in rows if ":multi:" not in r["oid"])
    total = Counter(map(address_key, rows))
    return [
        r
        for r in rows
        if total[address_key(r)] == 1
        or (":multi:" not in r["oid"] and singles[address_key(r)] == 1)
    ]


def main(path, east=None):
    rows = read_tile(path, SOURCE, "LOD2-")
    if east:
        rows.extend(read_tile(east, SOURCE["east"], "LOD2-E:"))
    unique = select_unique(rows)
    counts = Counter()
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
    main(*sys.argv[1:])
