"""Build the Oakland County, Michigan parcel-center projection without tax identifiers."""

import csv
import hashlib
import json
from urllib.parse import urlencode

import duckdb
from download import get, root
from storage import connect, save

layer = "https://gisservices.oakgov.com/arcgis/rest/services/Enterprise/EnterpriseOpenParcelDataMapService/MapServer/0"
fields = "OBJECTID,SITESTREETNUMBER,SITEPREFIXONE,SITESTREETNAME,SITESTREETTYPE,SITESUFFIXONE,SITECITY,SITEZIPCODE"
where = "SITESTREETNUMBER IS NOT NULL AND SITESTREETNAME IS NOT NULL"


def fetch(name, receipts, **args):
    url = layer + "/query?" + urlencode({"f": "json", **args})
    path = get("parcel9-" + name, url)
    receipt = json.loads(path.with_suffix(".json").read_text())
    data = path.read_bytes()
    if receipt["url"] != url or receipt["sha256"] != hashlib.sha256(data).hexdigest():
        raise ValueError("County snapshot mismatch")
    obj = json.loads(data)
    if "error" in obj:
        raise ValueError("County query failed")
    receipts.append(receipt)
    return obj


def rows(receipts):
    count = fetch("count", receipts, where=where, returnCountOnly="true")["count"]
    last, total = -1, 0
    for page in range(count + 1):
        obj = fetch(
            str(page),
            receipts,
            where=where + f" AND OBJECTID>{last}",
            outFields=fields,
            outSR=4326,
            orderByFields="OBJECTID",
            resultRecordCount=2000,
            returnGeometry="true",
        )
        if obj["spatialReference"]["wkid"] != 4326:
            raise ValueError("Expected geographic coordinates")
        receipts[-1]["rows"] = len(obj["features"])
        for item in obj["features"]:
            r = item["attributes"]
            if r["OBJECTID"] <= last:
                raise ValueError("Out-of-order parcel page")
            last = r["OBJECTID"]
            total += 1
            point = item.get("geometry")
            if not point or not r["SITESTREETNUMBER"] or not r["SITESTREETNAME"]:
                continue
            street = " ".join(
                r[key].strip() for key in fields.split(",")[2:6] if r[key]
            )
            yield (
                f"OC:{last}",
                r["SITESTREETNUMBER"],
                street,
                r["SITECITY"],
                r["SITEZIPCODE"],
                point["x"],
                point["y"],
            )
        if not obj.get("exceededTransferLimit") or not obj["features"]:
            break
    if total != count:
        raise ValueError("Incomplete parcel snapshot")


if __name__ == "__main__":
    pages = []
    tmp = root / "oakland.csv"
    with tmp.open("w") as f:
        writer = csv.writer(f)
        writer.writerow(["id", "house", "street", "city", "zip", "lng", "lat"])
        writer.writerows(rows(pages))
    db = duckdb.connect(config={"threads": 2, "memory_limit": "2GB"})
    db.execute("""copy (select id, house, street, 'Oakland' as county, city,
        null::varchar postal, null::varchar urb, zip, lng::double lng, lat::double lat,
        'Parcel center' placement, 'Oakland County, Michigan' provider,
        null::varchar lifecycle
        from read_csv('.cache/oakland.csv', header=true, all_varchar=true)
        where house::int>0 and trim(street)<>'' and regexp_full_match(zip,'[0-9]{5}')
        and lng::double between -180 and 180 and lat::double between -90 and 90
        order by id) to '.cache/oakland.parquet' (format parquet,compression zstd)""")
    tmp.unlink()
    dest = root / "oakland.parquet"
    info = dest.with_suffix(".json")
    count = db.execute("select count(*) from '.cache/oakland.parquet'").fetchone()[0]
    digest = hashlib.sha256(dest.read_bytes()).hexdigest()
    info.write_text(json.dumps({"pages": pages, "rows": count, "sha256": digest}))
    print("Projected parcels", count, digest)
    client = connect()
    if client:
        for path in (dest, info):
            save(client, path, f"county/26125/{digest}/{path.name}")
