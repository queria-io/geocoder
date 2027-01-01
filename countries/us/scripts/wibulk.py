"""Project the public-domain WLIP V12 county downloads to local sites."""

import hashlib
import json
import tempfile
import zipfile
from pathlib import Path

import download
import shapefile
from open_points import build, sources

COUNTIES = {
    "55031": "Douglas",
    "55081": "Monroe",
    "55037": "Florence",
    "55053": "Jackson",
    "55079": "Milwaukee",
    "55025": "Dane",
    "55123": "Vernon",
    "55023": "Crawford",
}
RELEASES = {
    "55031": "84546e662440754d425e284fd5c373898e00b2abf83d7019e4905441d27e0b22",
    "55081": "c641126c556862e48e86886ec70afa743efe0f920c07786f9762ae2b672e6bbd",
    "55037": "124e19685298afd65f1bc2b505a1ee94740577d0393ce52727433c616aab3b47",
    "55053": "3aae460c4205f132d1723cd26b19808828a2d306984ad236689f0cd404cb1902",
    "55023": "451e6810f6f681667e4517f6c99ef6d1f49b6b89560ef7607dde23de587e2ba8",
    "55025": "35e57a85d63f9899b3eaaccca2277b475cbf06f6f192d42d66097fb030fe8f4a",
    "55079": "a1d683b80a4e33bc1b9614ba6ebdcbf44b16ac3f62239b44965c05f329a1271e",
    "55123": "c54e119015f02528f673eb49e393f751d1718bbecccfa8736ef76c718bd18143",
}
FIELDS = [
    "PARCELFIPS",
    "ADDNUMPREF",
    "ADDNUM",
    "ADDNUMSUFF",
    "PREFIX",
    "STREETNAME",
    "STREETTYPE",
    "SUFFIX",
    "PLACENAME",
    "ZIPCODE",
    "LONGITUDE",
    "LATITUDE",
]


def register(code):
    name = COUNTIES[code]
    key = "wi12-" + code
    sources[key] = {
        "state": "WI",
        "county": name,
        "code": code,
        "revision": 1200,
        "url": f"https://web.s3.wisc.edu/parcels/v12_parcels/county/V1200_Wisconsin_Parcels_{name.upper()}_SHP.zip",
        "credit": "WLIP V12, Wisconsin DOA and SCO (2026)",
        "parcel": True,
        "number": "ADDNUM",
        "prefix": "ADDNUMPREF",
        "suffix": "ADDNUMSUFF",
        "street": "PREFIX STREETNAME STREETTYPE SUFFIX",
        "city": "PLACENAME",
        "zip": "ZIPCODE",
    }
    return key


def records(p, key, receipts, *, situs=False):
    source = sources[key]
    code = source["code"]
    meta = json.loads(Path(str(p) + ".json").read_bytes())
    with p.open("rb") as f:
        sha = hashlib.file_digest(f, "sha256").hexdigest()
    if sha != meta["sha256"] or meta["url"] != source["url"] or sha != RELEASES[code]:
        raise ValueError("Review the WLIP release")
    with zipfile.ZipFile(p) as z:
        (path,) = [n for n in z.namelist() if n.lower().endswith(".dbf")]
        with (
            z.open(path) as stream,
            shapefile.Reader(dbf=stream, encoding="cp1252") as reader,
        ):
            if not set(FIELDS) <= {f[0] for f in reader.fields[1:]}:
                raise ValueError("Unexpected WLIP schema")
            meta.update(rows=len(reader), member=path)
            receipts.append(meta)
            fields = FIELDS + (["SITEADRESS"] if situs else [])
            for row in reader.iterRecords(fields=fields):
                a = row.as_dict()
                if str(a["PARCELFIPS"]).zfill(3) != code[2:]:
                    raise ValueError("Unexpected county")
                if not a["ADDNUM"] or not a["STREETNAME"]:
                    continue
                a["OBJECTID"] = row.oid + 1
                for field in ("LONGITUDE", "LATITUDE"):
                    a[field] = float(a[field] or 0)
                yield {"attributes": a}


def fetch(key, receipts, *, polygons=False, situs=False):
    # Keep the raw DBF, including non-site fields, out of persistent storage.
    root = download.root
    stop = root / "stop-web.s3.wisc.edu"
    if stop.exists():
        raise RuntimeError("Source paused after HTTP denial")
    with tempfile.TemporaryDirectory(dir="/dev/shm") as td:
        try:
            download.root = Path(td)
            path = download.get(key + ".zip", sources[key]["url"])
            yield from records(path, key, receipts, situs=situs)
            if polygons:
                with zipfile.ZipFile(path) as archive:
                    for ext in ("shp", "shx", "prj"):
                        (member,) = [n for n in archive.namelist() if n.lower().endswith("." + ext)]
                        (root / (key + "." + ext)).write_bytes(archive.read(member))
        finally:
            download.root = root
            for marker in Path(td).glob("stop-*"):
                (root / marker.name).touch()


if __name__ == "__main__":
    for code in ("55079", "55025", "55123", "55023"):
        build(register(code), fetch)
