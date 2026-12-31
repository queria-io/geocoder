"""Project public Florida situs facts and parcel centers for an isolated trial."""

import csv
import hashlib
import json
import re
import sys
import tempfile
import time
from http.client import IncompleteRead
from pathlib import Path
from urllib.parse import urlencode

import duckdb
from download import get, root
from storage import connect, save

layer = "https://services9.arcgis.com/Gh9awoU677aKree0/arcgis/rest/services/Florida_Statewide_Parcel_Centroid_Version/FeatureServer/0"
revision = 1794844431165
counties = {
    "12005": (13, "Bay"),
    "12027": (24, "DeSoto"),
    "12037": (29, "Franklin"),
    "12039": (30, "Gadsden"),
    "12073": (47, "Leon"),
    "12075": (48, "Levy"),
    "12093": (57, "Okeechobee"),
    "12095": (58, "Orange"),
    "12099": (60, "Palm Beach"),
    "12113": (67, "Santa Rosa"),
    "12121": (71, "Suwannee"),
}
fields = "OBJECTID,CO_NO,PHY_ADDR1,PHY_CITY,PHY_ZIPCD"


# Direct PTO releases have their own version and feature order.
pto_url = (
    "https://floridarevenue.com/property/dataportal/Documents/PTO%20Data%20Portal/"
    "Map%20Data/2026F/2026F%20PAR/"
)
pto_archives = {
    "12005": (
        "bay_2026Ppar.zip",
        "e4ba8ff10a90a8bac80f42e4198789011befeb7011d30c6f1016e29c7738afef",
    ),
    "12039": (
        "gadsden_2026Ppar.zip",
        "d51199d426b3063e2b4b0520a65443a1bd91b2eb62aace35c3fbb675ba8f7066",
    ),
    "12073": (
        "leon_2026Ppar.zip",
        "a437c993e51b9bbf43b94b5906b57e087c1a88c3fb9fa6cb7df78faa8e6e66bb",
    ),
    "12075": (
        "levy_2026Ppar.zip",
        "4895bcda16d181ae99262ff878acf99f3f6c231b3bc46980826c52bc80becc56",
    ),
    "12093": (
        "okeechobee_2026Ppar.zip",
        "4b0c61cd54ddaa08e24d957277acb0c152e4a098934e2e72d1bd8ae24ddbe2bd",
    ),
    "12113": (
        "santarosa_2026Ppar.zip",
        "0fee938d72de6fb39cd7cb50e090a481dfe4f3be9746af9f182e9679de8a8aa5",
    ),
    "12121": (
        "suwannee_2026Ppar.zip",
        "2514c1f5d819b60896591faa61b884d7c8fb368dca45ede4b5fc475b46f77a5c",
    ),
}
portal = {
    code: ("2026Ppar", pto_url + filename, digest)
    for code, (filename, digest) in pto_archives.items()
}


def version(code):
    return portal[code][0] if code in portal else revision


def parcel_shapes(reader, receipt):
    import shapefile

    # Use the original record index so a deleted DBF row or empty polygon
    # cannot shift the pairing between addresses and parcel geometries.
    for record in reader.iterRecords(fields=fields.split(",")[1:]):
        if not record.PHY_ADDR1 or not record.PHY_ZIPCD:
            continue
        try:
            shape = reader.shape(record.oid)
        except shapefile.ShapefileException as exc:
            if "requires non-empty points or non-empty lines" not in str(exc):
                raise
            receipt["empty_shapes"] = receipt.get("empty_shapes", 0) + 1
            continue
        if shape.shapeType:
            yield record, shape


def parcel_rows(code, receipts):
    import io
    import urllib.request

    from download import SlowRedirect

    _, url, digest = portal[code]
    stop = root / ("stop-" + urllib.parse.urlparse(url).hostname)
    if stop.exists():
        raise ValueError("Source paused")
    time.sleep(1.1)
    try:
        with urllib.request.build_opener(SlowRedirect).open(url, timeout=180) as src:
            raw = src.read(32 * 1024**2)
    except urllib.error.HTTPError as exc:
        if exc.code in (403, 429):
            stop.touch()
        raise
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Review changed PTO parcel release")
    receipt = {"url": url, "sha256": digest, "bytes": len(raw)}
    receipts.append(receipt)
    yield from read_parcels(io.BytesIO(raw), counties[code][0], receipt)


def read_parcels(source, number, receipt):
    import io
    import zipfile

    import pyproj
    import shapefile
    import shapely

    with zipfile.ZipFile(source) as archive:

        def part(ext):
            (name,) = [x for x in archive.namelist() if x.lower().endswith("." + ext)]
            return archive.read(name)

        project_xy = pyproj.Transformer.from_crs(
            part("prj").decode(), 4326, always_xy=True
        )
        with shapefile.Reader(
            shp=io.BytesIO(part("shp")),
            dbf=io.BytesIO(part("dbf")),
            shx=io.BytesIO(part("shx")),
            encoding="latin1",
        ) as reader:
            receipt["rows"] = len(reader)
            for record, shape in parcel_shapes(reader, receipt):
                a = record.as_dict()
                if int(a["CO_NO"]) != number:
                    raise ValueError("Unexpected county")
                geom = shapely.geometry.shape(shape.__geo_interface__)
                if geom.geom_type != "Polygon" or not geom.is_valid or geom.is_empty:
                    continue
                pt = geom.centroid
                if not geom.contains(pt):
                    pt = geom.representative_point()
                x, y = project_xy.transform(pt.x, pt.y)
                a["OBJECTID"] = record.oid
                yield a, {"x": x, "y": y}


def download(name, url):
    for attempt in range(4):
        try:
            return get(name, url)
        except (IncompleteRead, TimeoutError, RuntimeError) as exc:
            if attempt == 3 or (
                isinstance(exc, RuntimeError)
                and not str(exc).endswith(("HTTP 502", "HTTP 503", "HTTP 504"))
            ):
                raise
            time.sleep(5 * 2**attempt)


def check_revision():
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        path = download(
            str((Path(tmp) / "layer").relative_to(root.resolve())), layer + "?f=json"
        )
        data = json.loads(path.read_bytes())
        if data.get("error", {}).get("code") in (403, 429):
            (root / "stop-services9.arcgis.com").touch()
            raise ValueError("Source paused")
        if data["editingInfo"]["dataLastEditDate"] != revision:
            raise ValueError("Review changed Florida release")


def pages(code, receipts):
    number, _ = counties[code]

    def fetch(name, where=f"CO_NO={number}", **params):
        url = layer + "/query?" + urlencode(dict(f="json", where=where, **params))
        path = download(f"fdor-{revision}-{code}-{name}", url)
        meta = json.loads(path.with_suffix(".json").read_bytes())
        raw = path.read_bytes()
        if meta["url"] != url or meta["sha256"] != hashlib.sha256(raw).hexdigest():
            raise ValueError("Source mismatch")
        data = json.loads(raw)
        if "error" in data:
            if data["error"]["code"] in (403, 429):
                (root / "stop-services9.arcgis.com").touch()
            raise ValueError("Source query failed", code, name, data["error"]["code"])
        receipts.append(meta)
        return data

    count = fetch("total", returnCountOnly="true")["count"]
    print(code, count, flush=True)
    ids = sorted(fetch("ids", returnIdsOnly="true")["objectIds"])
    if not count or len(set(ids)) != count or len(ids) != count:
        raise ValueError("Incomplete county")
    for offset in range(0, count, 16000):
        batch = ids[offset : offset + 16000]
        data = fetch(
            f"range-{batch[0]}-{batch[-1]}",
            where=f"OBJECTID BETWEEN {batch[0]} AND {batch[-1]} AND CO_NO={number}",
            outFields=fields,
            resultType="standard",
            resultRecordCount=16000,
            returnGeometry="true",
            outSR=4326,
        )
        rows = data["features"]
        if (
            data["spatialReference"]["wkid"] != 4326
            or sorted(x["attributes"]["OBJECTID"] for x in rows) != batch
        ):
            raise ValueError("Incomplete parcel page")
        receipts[-1]["rows"] = len(rows)
        for item in rows:
            a = item["attributes"]
            if a["CO_NO"] != number:
                raise ValueError("Unexpected county")
            yield a, item.get("geometry")
        print(code, offset + len(batch), flush=True)


def project(code, a, point):
    number, county = counties[code]
    street = " ".join((a["PHY_ADDR1"] or "").upper().split())
    match = re.fullmatch(r"([1-9][0-9]*[A-Z]?) (.+)", street)
    zipcode = str(int(a["PHY_ZIPCD"] or 0))
    if (
        not point
        or not match
        or not re.fullmatch(r"3[0-4][0-9]{3}(?:[0-9]{4})?", zipcode)
    ):
        return
    if not (-88 <= point["x"] <= -79 and 24 <= point["y"] <= 32):
        return
    return (
        f"FLDOR:{version(code)}:{number}:{a['OBJECTID']}",
        match[1],
        match[2],
        county,
        (a["PHY_CITY"] or "").strip() or None,
        zipcode[:5],
        point["x"],
        point["y"],
        f"Florida Department of Revenue / {county} County Property Appraiser",
    )


def verified(code, files):
    from pto import catalog, verify_release

    if code not in catalog or root / "roads" / (code + ".parquet") not in files:
        raise ValueError("Missing Florida county roads")
    dest = root / f"florida-{code}.parquet"
    receipt = json.loads(dest.with_suffix(".json").read_bytes())
    if receipt["revision"] == "2026Ppar":
        verify_release(code, receipt)
    elif code not in counties or receipt["revision"] != version(code):
        raise ValueError("Unsupported Florida release")
    if (
        receipt["county"] != code
        or receipt["sha256"] != hashlib.sha256(dest.read_bytes()).hexdigest()
    ):
        raise ValueError("Invalid Florida projection")
    return dest


def build(code):
    receipts = []
    if code not in portal:
        check_revision()
    dest = root / f"florida-{code}.parquet"
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        path = Path(tmp) / "projection.csv"
        with path.open("w", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(
                [
                    "id",
                    "house",
                    "street",
                    "county",
                    "city",
                    "zip",
                    "lng",
                    "lat",
                    "provider",
                ]
            )
            source = parcel_rows if code in portal else pages
            for a, point in source(code, receipts):
                row = project(code, a, point)
                if row:
                    writer.writerow(row)
        if code not in portal:
            check_revision()
        with duckdb.connect(config={"threads": 2, "memory_limit": "2GB"}) as db:
            db.execute(f"""copy (select id,house,street,county,city,null::varchar postal,
                null::varchar urb,zip,lng::double lng,lat::double lat,
                'Parcel center' placement,provider,null::varchar lifecycle
                from read_csv('{path}',header=true,all_varchar=true,delim=',',quote='"',escape='"')
                qualify count(distinct (lng,lat)) over(partition by house,street,zip)=1
                order by id) to '{tmp}/out.parquet' (format parquet,compression zstd)""")
            n = db.execute(f"select count(*) from '{tmp}/out.parquet'").fetchone()[0]
        if not n:
            raise ValueError("Empty projection")
        (Path(tmp) / "out.parquet").replace(dest)
    digest = hashlib.sha256(dest.read_bytes()).hexdigest()
    info = dest.with_suffix(".json")
    info.write_text(
        json.dumps(
            {
                "county": code,
                "revision": version(code),
                "pages": receipts,
                "rows": n,
                "sha256": digest,
            }
        )
    )
    print(code, "retained", n, flush=True)
    client = connect()
    if client:
        for p in (dest, info):
            save(client, p, f"county/{code}/fdor/{digest}/{p.name}")


if __name__ == "__main__":
    for code in sorted(set(sys.argv[1].split(","))):
        if code not in counties:
            raise ValueError("Unsupported county")
        try:
            build(code)
        except duckdb.Error:
            raise ValueError("Florida projection failed for " + code) from None
