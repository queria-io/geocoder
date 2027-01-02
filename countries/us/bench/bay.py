"""Combine one-unit assessor records and separately published building geometry."""

from sample import root, assign
from download import get
import urllib.parse, json, shapely, re, collections, random, hashlib


def data(key, table, fields, where, order):
    sizes = 20000
    for offset in range(0, 400000, sizes):
        args = {
            "$select": fields,
            "$where": where,
            "$order": order,
            "$limit": sizes,
            "$offset": offset,
        }
        url = (
            "https://data.sfgov.org/resource/"
            + table
            + ".json?"
            + urllib.parse.urlencode(args, quote_via=urllib.parse.quote)
        )
        rows = json.load(open(get(f"bay-{key}-{offset}", url)))
        print(key, offset, len(rows), flush=True)
        yield from rows
        if len(rows) < sizes:
            return
    raise ValueError("Unfinished download")


if __name__ == "__main__":
    rolls = collections.defaultdict(list)
    shapes = collections.defaultdict(list)
    for row in data(
        "roll",
        "wv5m-vpq2",
        "property_location,parcel_number",
        "closed_roll_year=2025 AND use_code='SRES' AND number_of_units=1 AND year_property_built between '1800' and '2009'",
        "parcel_number,row_id",
    ):
        rolls[row["parcel_number"]].append(row.get("property_location", ""))
    for row in data(
        "shape", "ynuv-fyni", "mblr,shape", "mblr is not null", "sf16_bldgid,:id"
    ):
        if row["mblr"].startswith("SF") and row.get("shape"):
            shapes[row["mblr"][2:]].append(row["shape"])
    accepted = []
    seen = set()
    for parcel, items in rolls.items():
        if len(items) != 1 or len(shapes[parcel]) != 1:
            continue
        loc = items[0]
        # Single civic number only. The last four positions identify a unit.
        if not re.fullmatch(r"0000 \d{4} .{20}[A-Z ]{2}0000", loc):
            continue
        house = int(loc[5:9])
        if not house:
            continue
        core = loc[10:30].strip()
        kind = loc[30:32].strip()
        if not core:
            continue
        street = f"{house} {core} {kind}".strip()
        if street in seen:
            continue
        geom = shapely.geometry.shape(shapes[parcel][0])
        if len(geom.geoms) != 1 or not geom.is_valid or geom.is_empty:
            continue
        center = (
            geom.centroid
            if geom.contains(geom.centroid)
            else geom.representative_point()
        )
        seen.add(street)
        accepted.append(
            dict(
                id=hashlib.sha256(("sf" + parcel).encode()).hexdigest(),
                address=f"{street}, San Francisco, CA",
                state="CA",
                lat=center.y,
                lng=center.x,
                pattern="numeric" if core[0].isdigit() else "named",
            )
        )
    random.Random(2026122905).shuffle(accepted)
    if len(accepted) < 5000:
        raise ValueError("Review source mapping")
    print("Eligible", len(accepted))
    for split, rows in [("dev", accepted[:2000]), ("check", accepted[2000:5000])]:
        assign(rows)
        path = root / f"bay-{split}.json"
        path.write_text(json.dumps(rows))
        print(split, len(rows), hashlib.sha256(path.read_bytes()).hexdigest())
