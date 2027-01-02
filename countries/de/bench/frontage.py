"""Independent street-side targets. Never load these records into a search index."""

import collections
import hashlib
import json
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import pyproj

src = Path(sys.argv[1])
with src.open("rb") as stream:
    if (
        hashlib.file_digest(stream, "sha256").hexdigest()
        != "6b9938ba278f5287de908b44dbd6ac5f46b6a329945ed035dfd602db6a0b1a5b"
    ):
        raise ValueError("Review updated tree survey")
convert = pyproj.Transformer.from_crs(25832, 4326, always_xy=True)


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def fold(street):
    s = (
        unicodedata.normalize("NFC", street)
        .casefold()
        .replace("ä", "ae")
        .replace("ö", "oe")
        .replace("ü", "ue")
    )
    return re.sub("str$", "strasse", re.sub("[^a-z0-9]", "", s))


groups = collections.defaultdict(list)
counts = collections.Counter()
with (
    zipfile.ZipFile(src) as archive,
    archive.open(next(n for n in archive.namelist() if n.endswith(".gml"))) as data,
):
    for _, item in ET.iterparse(data):
        if not item.tag.endswith("}strassenbaumkataster"):
            continue
        counts["cityTrees"] += 1

        def field(key, item=item):
            return (item.findtext("{*}" + key) or "").strip()

        street, number, district = map(field, ["strasse", "hausnummer", "stadtteil"])
        pos = item.find(".//{*}Point")
        oid = item.attrib["{http://www.opengis.net/gml}id"]
        item.clear()
        if (
            not street
            or not district
            or not re.fullmatch("[1-9][0-9]*[ ]?[a-zA-Z]?", number)
            or pos is None
        ):
            continue
        if pos.get("srsName") != "EPSG:25832":
            raise ValueError("Check CRS")
        x, y = map(float, pos.findtext("{*}pos").split())
        lon, lat = convert.transform(x, y)
        if not (9.74 < lon < 10.32 and 53.43 < lat < 53.73):
            continue
        counts["simple"] += 1
        road = fold(street)
        key = road, number.replace(" ", "").lower()
        groups[key].append((oid, street, number, district, lon, lat))
buckets = collections.defaultdict(list)
points = set()
for (road, number), items in sorted(groups.items()):
    # Exclude broad or contradictory tree groups. Choose an observed trunk, never a synthetic centroid.
    if (
        len({i[3] for i in items}) != 1
        or max(i[4] for i in items) - min(i[4] for i in items) > 0.00045
        or max(i[5] for i in items) - min(i[5] for i in items) > 0.00027
    ):
        continue
    oid, street, num, district, lon, lat = min(
        items, key=lambda i: digest("tree1:" + i[0])
    )
    if (lon, lat) in points:
        continue
    points.add((lon, lat))
    panel = ["dev", "check", "audit"][int(digest("street1:" + road), 16) % 3]
    buckets[panel].append(
        {
            "street": street,
            "number": num,
            "oid": oid,
            "municipality": "Hamburg",
            "district": district,
            "plz": None,
            "state": "HH",
            "lat": lat,
            "lon": lon,
        }
    )
print(counts, len(groups), len(points))
for panel, size in [("dev", 300), ("check", 600), ("audit", 600)]:
    options = buckets[panel]
    sample = sorted(options, key=lambda r: digest("site1:" + r["oid"]))[:size]
    if len(sample) != size:
        raise ValueError("Insufficient sample")
    dest = Path(".cache", "front-" + panel + ".json")
    dest.write_text(json.dumps(sample, ensure_ascii=False))
    print(
        panel,
        len(options),
        len(sample),
        len({fold(r["street"]) for r in sample}),
        hashlib.sha256(dest.read_bytes()).hexdigest(),
    )

# Reserve streets never used in the original experiments. Keep each street
# in its original partition, including the unused audit pool.
if "--reserve" in sys.argv:
    used = {
        fold(row["street"])
        for p in buckets
        for row in json.loads(Path(".cache", "front-" + p + ".json").read_text())
    }
    for panel, size in [("dev", 1000), ("check", 3000), ("audit", 3000)]:
        pool = [row for row in buckets[panel] if fold(row["street"]) not in used]
        sample = sorted(pool, key=lambda r: digest("reserve2:" + r["oid"]))[:size]
        assert len(sample) == size
        roads = {fold(row["street"]) for row in sample}
        used.update(roads)
        dest = Path(".cache", "front-new-" + panel + ".json")
        dest.write_text(json.dumps(sample, ensure_ascii=False))
        print(
            panel,
            len(pool),
            len(sample),
            len(roads),
            hashlib.sha256(dest.read_bytes()).hexdigest(),
        )
