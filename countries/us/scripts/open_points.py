"""Import reviewed local site address releases into the existing regional schema."""

import csv
import hashlib
import json
import re
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlencode, urlparse

import duckdb
from download import root
from florida import download
from storage import connect, save

# Compare the complete publisher notices, including any additional restrictions.
notices = {
    "7ad3f1a08f634f859d649b59b3304d93": "761f75133c9de00385415753f76c69c118257b007148aeee22f72208740a0d09",
    "4e2dcd52f44945ba8ee47bdd49a25391": "7b4fa7638b53d804db5a68bac0382aa77c74755b23de89edbcd4eb41e3ab78f3",
    "6b07e11378474ba0b45b38d71677af87": "bdaaf62e9f50f8d098821e3f9594b7c984c7391890fc21e7adfd1442d68e3966",
    "00c00a0499e44f2d82d3b320af34e26e": "bc77fab84ec6acef5545f66df5790e01c3162481ae47809d4b11e4d09d4d28f6",
    "75f350634c2e489095a5dec5cb55b75d": "ca31b865fc57ac74d21a434411efc232ed8d3bffc7f1e0890145673638d650d8",
    "2386813b23ea4e51a009f7d1d6b76e02": "a8aec946ae1285b0ab7676e420c1a257b12bf7e85a361def8c6c995f898eaaef",
}

sources = {
    "hillsborough": {
        "state": "FL",
        "county": "Hillsborough",
        "code": "12057",
        "revision": 1798256407654,
        "terms": "https://creativecommons.org/licenses/by/4.0/",
        "credit": "Hillsborough County, FL (CC BY 4.0, filtered and normalized)",
        "number": "ADDRNUM",
        "street": "FULLNAME",
        "city": "POSTALCOMM",
        "zip": "ZIP",
        "where": "STATUS='Current' AND POINTTYPE='Location' AND UNITID IS NULL",
        "item": "7ad3f1a08f634f859d649b59b3304d93",
        "owner": "HillsboroughCounty",
        "layer": 0,
    },
    "dekalb": {
        "state": "GA",
        "county": "DeKalb",
        "code": "13089",
        "revision": 1748864166809,
        "terms": "https://creativecommons.org/licenses/by/4.0/",
        "credit": "DeKalb County GIS, GA (CC BY 4.0, filtered and normalized)",
        "number": "ADDRNUM",
        "suffix": "ADDRNUMSUF",
        "prefix": "PREADDRNUM",
        "street": "FULLNAME",
        "city": "POSTAL_CIT",
        "zip": "ZIPCODE",
        "oid": "FID",
        "where": "STATUS='Current' AND PRIMARYSEC='PRIMARY'",
        "item": "4e2dcd52f44945ba8ee47bdd49a25391",
        "owner": "gbdemisse",
        "layer": 0,
    },
    "napa": {
        "state": "CA",
        "county": "Napa",
        "code": "06055",
        "revision": 1798200489035,
        "terms": "https://opendatacommons.org/licenses/pddl/1-0/",
        "credit": "Napa County GIS (PDDL 1.0)",
        "number": "AddressNum",
        "street": "RoadName",
        "city": "PostalArea",
        "zip": "ZIP",
        "where": "Status='Current' AND AddressType='MainAddress'",
        "item": "6b07e11378474ba0b45b38d71677af87",
        "owner": "Napa_County_GIS",
        "layer": 0,
    },
    "ada": {
        "state": "ID",
        "county": "Ada",
        "code": "16001",
        "item": "00c00a0499e44f2d82d3b320af34e26e",
        "owner": "AdaCountyGIS",
        "layer": 21,
        "revision": 1798441341052,
        "terms": "CC0 (Public Domain)",
        "credit": "Ada County, Idaho (CC0)",
        "number": "AddNum",
        "suffix": "AddSfx",
        "street": "StPreMod StPreDir StPrefix StName StSuffix StPostDir StPostMod",
        "city": "CommName",
        "zip": "Zip4",
        "where": "Status='Active'",
    },
    "johns": {
        "state": "GA",
        "county": "Fulton",
        "code": "13121",
        "item": "75f350634c2e489095a5dec5cb55b75d",
        "owner": "JohnsCreekGA",
        "layer": 0,
        "revision": 1798052340331,
        "terms": "https://creativecommons.org/licenses/by/4.0/",
        "credit": "City of Johns Creek, GA (CC BY 4.0, filtered and normalized)",
        "number": "StreetNumber",
        "street": "FullStNm",
        "city": "City",
        "zip": "Zip",
        "where": "Status='Active' AND PtType='Main Address'",
    },
}

# Esri Community Maps releases under CC BY 4.0, before any downstream imports.
for code, state, county, place, item in [
    ("13117", "GA", "Forsyth", "Forsyth County", "0641b86ab0f449d990278a5df8066036"),
    ("42029", "PA", "Chester", "Chester County", "eafffc5ac75e47a1a29716341ffa5f26"),
    ("06107", "CA", "Tulare", "Visalia", "6654118947a347ef902fb723bb815709"),
    ("13179", "GA", "Liberty", "Hinesville", "e28584a6611d4c759e1427324472d223"),
]:
    notices[item] = "ca9f76a3009d4dfad678dd030047a824b47f75c0969a95e077c875493209b95f"
    sources[place.removesuffix(" County").lower()] = {
        "state": state,
        "county": county,
        "code": code,
        "revision": 1623361751453,
        "terms": "Creative Commons by Attribution (CC BY 4.0)",
        "credit": f"Esri Community Maps Contributors; {place}, {state} (CC BY 4.0, filtered and normalized)",
        "number": "addr_housenumber",
        "street": "addr_street",
        "city": "addr_city",
        "zip": "addr_postcode",
        "where": f"addr_state='{state}'",
        "item": item,
        "owner": "dkensok_osm",
        "layer": 0,
    }

# WLIP V12 schema, Recommended Citation section, declares public domain.
for code, county in {
    "55049": "Iowa",
    "55065": "Lafayette",
    "55125": "Vilas",
    "55085": "Oneida",
    "55113": "Sawyer",
    "55035": "Eau Claire",
    "55119": "Taylor",
    "55061": "Kewaunee",
    "55067": "Langlade",
    "55115": "Shawano",
}.items():
    sources["wi" + code] = {
        "state": "WI",
        "code": code,
        "county": county,
        "item": "2386813b23ea4e51a009f7d1d6b76e02",
        "owner": "djvogel2_WI_DOA",
        "layer": 0,
        "revision": 1798061270912,
        "terms": "06/30/2026",
        "credit": "WLIP V12, Wisconsin DOA and SCO (2026)",
        "number": "ADDNUM",
        "prefix": "ADDNUMPREFIX",
        "suffix": "ADDNUMSUFFIX",
        "street": "PREFIX STREETNAME STREETTYPE SUFFIX",
        "city": "PLACENAME",
        "zip": "ZIPCODE",
        "where": f"PARCELFIPS='{code[2:]}' AND ADDNUM IS NOT NULL AND STREETNAME IS NOT NULL",
        "parcel": True,
    }


def fetch(name, url, receipts):
    path = download(name, url)
    raw = path.read_bytes()
    meta = json.loads(Path(str(path) + ".json").read_bytes())
    if meta["url"] != url or hashlib.sha256(raw).hexdigest() != meta["sha256"]:
        raise ValueError("Snapshot mismatch")
    obj = json.loads(raw)
    if "error" in obj:
        if obj["error"]["code"] in (403, 429):
            (root / ("stop-" + urlparse(url).hostname)).touch()
        raise ValueError("Service error", obj["error"]["code"])
    receipts.append(meta)
    return obj


def verify(s, receipts):
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        prefix = str(Path(tmp).relative_to(root.resolve())) + "/"
        item = fetch(
            prefix + "item",
            "https://www.arcgis.com/sharing/rest/content/items/"
            + s["item"]
            + "?f=json",
            receipts,
        )
        notice = item.get("licenseInfo") or ""
        if (
            item["owner"] != s["owner"]
            or s["terms"] not in notice
            or hashlib.sha256(notice.encode()).hexdigest() != notices[s["item"]]
        ):
            raise ValueError("Review provider or license change")
        url = item["url"] + "/" + str(s["layer"])
        meta = fetch(prefix + "layer", url + "?f=json", receipts)
        if (
            meta["serviceItemId"] != s["item"]
            or meta["editingInfo"]["dataLastEditDate"] != s["revision"]
        ):
            raise ValueError("Review new release")
        return url


def pages(key, receipts):
    s = sources[key]
    layer = verify(s, receipts)

    def query(name, **params):
        url = layer + "/query?" + urlencode(dict(f="json", **params))
        return fetch(
            "sites-" + key + "-" + str(s["revision"]) + "-" + name, url, receipts
        )

    ids = sorted(query("ids", where=s["where"], returnIdsOnly="true")["objectIds"])
    if not ids or len(set(ids)) != len(ids):
        raise ValueError("Invalid object IDs")
    oid = s.get("oid", "OBJECTID")
    columns = [oid, s["number"], *s["street"].split(), s["city"], s["zip"]]
    if s.get("suffix"):
        columns.append(s["suffix"])
    parcel = s.get("parcel", False)
    size = 2000 if parcel else 16000
    if parcel:
        columns.extend([s["prefix"], "LONGITUDE", "LATITUDE"])
    elif s.get("prefix"):
        columns.append(s["prefix"])
    for i in range(0, len(ids), size):
        batch = ids[i : i + size]
        obj = query(
            str(i),
            where=f"{oid} BETWEEN {batch[0]} AND {batch[-1]} AND " + s["where"],
            outFields=",".join(columns),
            returnGeometry="false" if parcel else "true",
            outSR=4326,
            resultType="standard",
            resultRecordCount=size,
        )
        rows = obj["features"]
        if (not parcel and obj["spatialReference"]["wkid"] != 4326) or sorted(
            x["attributes"][oid] for x in rows
        ) != batch:
            raise ValueError("Incomplete address page")
        receipts[-1]["rows"] = len(rows)
        print(key, i + len(rows), len(ids), flush=True)
        yield from rows
    verify(s, receipts)


def project(key, row, *, town_only=False):
    s = sources[key]
    a = row["attributes"]

    def field(k):
        return str(a.get(k) or "").upper().strip()

    house = field(s.get("prefix")) + field(s["number"]) + field(s.get("suffix"))
    street = " ".join(" ".join(field(k) for k in s["street"].split()).split())
    city = field(s["city"])
    z = field(s["zip"])
    if (
        not re.fullmatch(r"[A-Z0-9]+(?:-[A-Z0-9]+)?", house)
        or house == "0"
        or not street
        or (
            not re.fullmatch(r"[0-9]{5}", z)
            and not (town_only and s.get("parcel") and city and not z)
        )
    ):
        return
    if s.get("parcel"):
        lng, lat = a["LONGITUDE"], a["LATITUDE"]
        city = re.sub(r"^(CITY|TOWN|VILLAGE) OF ", "", city)
    else:
        g = row.get("geometry") or {}
        lng, lat = g.get("x"), g.get("y")
    if not lng or not lat or not (-125 < lng < -65 and 24 < lat < 50):
        return
    return (
        f"LOCAL:{key}:{s['revision']}:{a[s.get('oid', 'OBJECTID')]}",
        house,
        street,
        s["county"],
        city,
        z,
        lng,
        lat,
        "Parcel center" if s.get("parcel") else "Site address",
        s["credit"],
    )


def build(key, reader=pages):
    s = sources[key]
    receipts = []
    dest = root / f"sites-{key}.parquet"
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        with (Path(tmp) / "data.csv").open("w", newline="") as f:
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
                    "placement",
                    "provider",
                ]
            )
            for item in reader(key, receipts):
                row = project(key, item)
                if row:
                    writer.writerow(row)
        with duckdb.connect(config={"memory_limit": "2GB", "threads": 2}) as db:
            db.execute(f"""copy (select id,house,street,county,city,null::varchar postal,null::varchar urb,zip,
                lng::double lng,lat::double lat,placement,provider,null::varchar lifecycle
                from read_csv('{tmp}/data.csv',header=true,all_varchar=true,delim=',',quote='"',escape='"')
                qualify count(distinct (lng,lat)) over(partition by house,street,zip)=1
                and row_number() over(partition by house,street,zip,city order by id)=1
                order by id) to '{tmp}/out.parquet' (format parquet,compression zstd)""")
            n = db.execute(f"select count(*) from '{tmp}/out.parquet'").fetchone()[0]
        if not n:
            raise ValueError("Empty projection")
        (Path(tmp) / "out.parquet").replace(dest)
    info = dest.with_suffix(".json")
    digest = hashlib.sha256(dest.read_bytes()).hexdigest()
    info.write_text(
        json.dumps({"source": s, "pages": receipts, "rows": n, "sha256": digest})
    )
    print(key, "kept", n, flush=True)
    c = connect()
    if c:
        for p in (dest, info):
            save(c, p, f"county/{s['code']}/sites/{digest}/{p.name}")


def verified(key, state, roads):
    s = sources[key]
    path = root / f"sites-{key}.parquet"
    m = json.loads(path.with_suffix(".json").read_bytes())
    if (
        s["state"] != state
        or root / "roads" / (s["code"] + ".parquet") not in roads
        or m["source"] != s
        or hashlib.sha256(path.read_bytes()).hexdigest() != m["sha256"]
    ):
        raise ValueError("Invalid site snapshot")
    return path


def town_rows(key):
    """Read parcels without a ZIP from the same verified county release."""
    s = sources[key]
    if not s.get("parcel"):
        return
    info = json.loads((root / f"sites-{key}.json").read_bytes())
    offset = 0
    for page in info["pages"]:
        if not page.get("rows"):
            continue
        path = root / f"sites-{key}-{s['revision']}-{offset}"
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != page["sha256"]:
            raise ValueError("Parcel input hash mismatch")
        offset += page["rows"]
        for feature in json.loads(data)["features"]:
            if not feature["attributes"].get(s["zip"]):
                row = project(key, feature, town_only=True)
                if row and not row[5]:
                    yield row


if __name__ == "__main__":
    for k in sys.argv[1:]:
        try:
            build(k)
        except duckdb.Error:
            raise ValueError("Projection failed") from None
