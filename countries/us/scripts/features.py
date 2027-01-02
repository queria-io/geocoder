"""Build source-preserving county projections alongside the address partitions."""

import argparse
import csv
import hashlib
import json
import re
import shutil
import zipfile
from urllib.parse import urlencode

import duckdb
import shapefile
from download import get, root
from roads import fetch
from shapely.geometry import shape

layer = "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0"
folder = root / "features"


def verified(path, url):
    meta = json.loads(path.with_suffix(path.suffix + ".json").read_text())
    with path.open("rb") as stream:
        if (
            meta["url"] != url
            or hashlib.file_digest(stream, "sha256").hexdigest() != meta["sha256"]
        ):
            raise ValueError("Source receipt mismatch")
    return meta


def query(name, **args):
    url = layer + "/query?" + urlencode(args)
    path = get(name, url)
    receipt = verified(path, url)
    result = json.loads(path.read_bytes())
    if "error" in result:
        raise ValueError("Structure query failed")
    return result, receipt


def structures(code, out, receipts):
    where = f"FIPS='{code}' AND SOURCE='ORNL' AND IMAGE_NAME IS NOT NULL AND BUILD_ID IS NOT NULL"
    obj, receipt = query(
        f"foot-{code}-count", where=where, returnCountOnly="true", f="json"
    )
    total = obj["count"]
    receipts.append(dict(receipt, count=total))
    fields = [
        "OBJECTID",
        "BUILD_ID",
        "IMAGE_NAME",
        "FIPS",
        "OCC_CLS",
        "PRIM_OCC",
        "SQMETERS",
        "LONGITUDE",
        "LATITUDE",
    ]
    out.writerow([*fields, "geometry_valid", "wkt", "source_sha256"])
    previous = -1
    count = 0
    while count < total:
        data, meta = query(
            f"foot-{code}-{count}",
            where=f"{where} AND OBJECTID>{previous}",
            outFields=",".join(fields),
            orderByFields="OBJECTID",
            resultRecordCount=2000,
            outSR=4326,
            returnGeometry="true",
            f="geojson",
        )
        rows = data["features"]
        if not rows:
            raise ValueError("Incomplete county")
        receipts.append(dict(meta, rows=len(rows)))
        for item in rows:
            r = item["properties"]
            polygon = shape(item["geometry"])
            if (
                r["OBJECTID"] <= previous
                or r["FIPS"] != code
                or not r["IMAGE_NAME"]
                or not r["BUILD_ID"]
                or polygon.geom_type not in ("Polygon", "MultiPolygon")
                or polygon.is_empty
            ):
                raise ValueError("Invalid footprint or cursor")
            previous = r["OBJECTID"]
            out.writerow(
                [*(r[k] for k in fields), polygon.is_valid, polygon.wkt, meta["sha256"]]
            )
        count += len(rows)
    return total


def streets(code, out, receipts):
    from inputs import tiger

    path = fetch(code)
    meta = verified(path, tiger + f"ADDRFEAT/tl_2026_{code}_addrfeat.zip")
    with zipfile.ZipFile(path) as z:
        xml = z.read(next(x for x in z.namelist() if x.endswith(".shp.iso.xml")))
        if b"free to use in a product or publication" not in xml:
            raise ValueError("Review source terms")
    fields = [
        "TLID",
        "LINEARID",
        "FULLNAME",
        "ROAD_MTFCC",
        "LFROMHN",
        "LTOHN",
        "RFROMHN",
        "RTOHN",
        "ZIPL",
        "ZIPR",
        "PARITYL",
        "PARITYR",
    ]
    out.writerow(["county", "record_number", *fields, "wkt", "source_sha256"])
    with shapefile.Reader(str(path)) as reader:
        receipts.append(dict(meta, rows=len(reader)))
        for i, sr in enumerate(reader.iterShapeRecords(), 1):
            out.writerow(
                [
                    code,
                    i,
                    *(sr.record[k] for k in fields),
                    shape(sr.shape).wkt,
                    meta["sha256"],
                ]
            )
        return len(reader)


def build(kind, code):
    if not re.fullmatch("[0-9]{5}", code):
        raise ValueError("Expected county GEOID")
    dest = folder / kind / (code + ".parquet")
    dest.parent.mkdir(parents=True, exist_ok=True)
    meta = dest.with_suffix(".json")
    if meta.exists() and dest.exists():
        with dest.open("rb") as f:
            if (
                hashlib.file_digest(f, "sha256").hexdigest()
                != json.loads(meta.read_text())["sha256"]
            ):
                raise ValueError("Damaged county snapshot")
        return dest
    if shutil.disk_usage(root).free < 6 * 2**30:
        raise RuntimeError("Disk reserve")
    receipts = []
    tmp = dest.with_suffix(".csv")
    with tmp.open("w") as stream:
        expected = {"structures": structures, "streets": streets}[kind](
            code, csv.writer(stream), receipts
        )
    with duckdb.connect(config={"threads": 1, "memory_limit": "1GB"}) as db:
        rows = db.execute(f"""copy (select * from read_csv('{tmp}', header=true,
          delim=',',quote='"',escape='"',all_varchar=true)) to '{dest}.tmp' (format parquet,compression zstd)""").fetchone()[
            0
        ]
    if rows != expected:
        raise ValueError("Unexpected record count")
    tmp.unlink()
    dest.with_suffix(".parquet.tmp").replace(dest)
    with dest.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    meta.write_text(json.dumps({"rows": rows, "sha256": digest, "sources": receipts}))
    return dest


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("kind", choices=["structures", "streets"])
    parser.add_argument("counties", nargs="+")
    args = parser.parse_args()
    for county in args.counties:
        print(build(args.kind, county), flush=True)
