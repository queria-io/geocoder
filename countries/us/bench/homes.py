"""Reserve disjoint single-family housing samples using imagery footprints."""

import collections, csv, hashlib, json, random, re, sys, urllib.parse
import shapely
from sample import root, assign
from download import get

layer = "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0"
fields = "OBJECTID,PRIM_OCC,PROP_ADDR,PROP_CITY,PROP_ST,PROP_ZIP,STATE_FIPS,SOURCE,IMAGE_NAME,OUTBLDG"
# Upper bound from MAX(OBJECTID) on the September 2026 release.
ids = random.Random(2026122903).sample(range(1, 146381551), 4800)


def page(i):
    params = dict(
        objectIds=",".join(map(str, ids[150 * i : 150 * i + 150])),
        outFields=fields,
        outSR=4326,
        returnGeometry="true",
        f="geojson",
        where="SOURCE = 'ORNL' AND PRIM_OCC = 'Single Family Dwelling' AND IMAGE_NAME IS NOT NULL AND PROP_ADDR IS NOT NULL",
    )
    path = get(
        f"homes-{i:03}.geojson",
        layer + "/query?" + urllib.parse.urlencode(params, safe=","),
    )
    data = json.loads(path.read_text())
    if data.get("error") or data.get("properties", {}).get("exceededTransferLimit"):
        raise ValueError("Invalid feature response")
    return data["features"]


if __name__ == "__main__" and sys.argv[1] == "fetch":
    for i in range(len(ids) // 150):
        print(i, len(page(i)), flush=True)

county = "https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/BuildingFootprintUBIDFolio_gdb/FeatureServer/0"


def county_page(i):
    params = dict(
        where="SOURCE = 'L' AND BLDG_TYPE = 'RESIDENTIAL - SINGLE FAMILY : 1 UNIT' AND UNITS = 1 AND ADDRESS IS NOT NULL",
        outFields="OBJECTID,FOLIO,ADDRESS,CITY,ZIP_CODE,BLDG_TYPE,SOURCE,UNITS",
        returnGeometry="true",
        orderByFields="OBJECTID",
        outSR=4326,
        f="geojson",
        resultOffset=1000 * i,
        resultRecordCount=1000,
    )
    path = get(
        f"county-{i:03}.geojson",
        county + "/query?" + urllib.parse.urlencode(params, safe=","),
    )
    obj = json.loads(path.read_text())
    if "error" in obj:
        raise ValueError("County response error")
    return obj["features"]


if __name__ == "__main__" and sys.argv[1] == "county":
    for i in range(0, 60, 10):
        data = county_page(i)
        print(i, len(data), flush=True)
        if len(data) < 1000:
            break


def digest(x):
    return hashlib.sha256(x.encode()).hexdigest()


def reserve(panel):
    county_data = panel == "county"
    states = {
        x["state_code"]: x["st"] for x in csv.DictReader(open(root / "states.csv"))
    }
    groups = collections.defaultdict(list)
    seen, parcels = set(), set()
    pages = range(0, 60, 10) if county_data else range(32)
    for n in pages:
        for record in county_page(n) if county_data else page(n):
            p = record["properties"]
            if not record.get("geometry"):
                continue
            geometry = shapely.geometry.shape(record["geometry"])
            if (
                geometry.geom_type != "Polygon"
                or not geometry.is_valid
                or geometry.is_empty
            ):
                continue
            center = geometry.centroid
            if not geometry.contains(center):
                center = geometry.representative_point()
            if county_data:
                assert (
                    p["SOURCE"] == "L"
                    and p["UNITS"] == 1
                    and p["BLDG_TYPE"] == "RESIDENTIAL - SINGLE FAMILY : 1 UNIT"
                )
                st, road, city, z = "FL", p["ADDRESS"], p["CITY"], p["ZIP_CODE"]
                if not p["FOLIO"] or p["FOLIO"] in parcels:
                    continue
                parcels.add(p["FOLIO"])
            else:
                assert (
                    p["SOURCE"] == "ORNL" and p["PRIM_OCC"] == "Single Family Dwelling"
                )
                if p["OUTBLDG"] or not p["IMAGE_NAME"]:
                    continue
                st, road, city, z = (
                    states.get(p["STATE_FIPS"]),
                    p["PROP_ADDR"],
                    p["PROP_CITY"],
                    p["PROP_ZIP"],
                )
            z = (z or "").strip()
            if not re.fullmatch(r"\d{5}(?:-?\d{4})?", z):
                z = ""
            if (
                not road
                or not st
                or not (city or z)
                or not (
                    root / f"place_{next(k for k, v in states.items() if v == st)}.zip"
                ).exists()
            ):
                continue
            address = ", ".join(
                x.strip() for x in (road, city, st + " " + z) if x and x.strip()
            )
            label = re.sub("[^A-Z0-9]", "", address.upper())
            if label in seen:
                continue
            seen.add(label)
            pattern = (
                "grid"
                if re.match(r"^\d+ (?:N|S|E|W|NW|NE|SW|SE) \d+\b", road.upper())
                else "other"
            )
            split = "dev" if n < (20 if county_data else 16) else "check"
            groups[split].append(
                dict(
                    id=digest(panel + str(p["OBJECTID"])),
                    address=address,
                    lat=center.y,
                    lng=center.x,
                    state=st,
                    pattern=pattern,
                )
            )
    for split, rows in groups.items():
        assign(rows)
        dest = root / f"{panel}-{split}.json"
        dest.write_text(json.dumps(rows))
        if county_data:
            stripped = [
                {**r, "address": re.sub(r" \d{5}(?:-?\d{4})?$", "", r["address"])}
                for r in rows
            ]
            (root / f"nozip-{split}.json").write_text(json.dumps(stripped))
        print(
            dest,
            len(rows),
            len(set(r["state"] for r in rows)),
            digest(dest.read_text()),
            flush=True,
        )


if __name__ == "__main__" and sys.argv[1] == "reserve":
    reserve(sys.argv[2])
