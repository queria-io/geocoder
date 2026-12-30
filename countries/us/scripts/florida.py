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
    "12027": (24, "DeSoto"),
    "12037": (29, "Franklin"),
    "12095": (58, "Orange"),
    "12099": (60, "Palm Beach"),
}
fields = "OBJECTID,CO_NO,PHY_ADDR1,PHY_CITY,PHY_ZIPCD"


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
        f"FLDOR:{revision}:{number}:{a['OBJECTID']}",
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
    if code not in counties or root / "roads" / (code + ".parquet") not in files:
        raise ValueError("Missing Florida county roads")
    dest = root / f"florida-{code}.parquet"
    receipt = json.loads(dest.with_suffix(".json").read_bytes())
    if (
        receipt["county"] != code
        or receipt["revision"] != revision
        or receipt["sha256"] != hashlib.sha256(dest.read_bytes()).hexdigest()
    ):
        raise ValueError("Invalid Florida projection")
    return dest


def build(code):
    receipts = []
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
            for a, point in pages(code, receipts):
                row = project(code, a, point)
                if row:
                    writer.writerow(row)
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
                "revision": revision,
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
