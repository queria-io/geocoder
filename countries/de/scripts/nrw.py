"""Fetch NRW building references and freeze the ordered features without response timestamps."""

import csv
import gzip
import hashlib
import io
import json
import shutil
import time
import zipfile
from pathlib import Path

import requests

BASE = "https://ogc-api.nrw.de/gebref/v1/collections/gebref/items"
ROOT = Path(".cache/nrw")
EXPECTED = 4514112
LIMIT = 10000


def pages():
    ROOT.mkdir(exist_ok=True, parents=True)
    with requests.Session() as client:
        for offset in range(0, EXPECTED, LIMIT):
            path = ROOT / f"{offset:07d}.json"
            url = BASE + f"?f=json&limit={LIMIT}&offset={offset}"
            compressed = path.with_suffix(".json.gz")
            if path.exists():
                raw = path.read_bytes()
            elif compressed.exists():
                raw = gzip.decompress(compressed.read_bytes())
            else:
                if (ROOT / "stop").exists() or shutil.disk_usage(
                    ROOT
                ).free < 8_000_000_000:
                    raise RuntimeError("Check download status and free space")
                time.sleep(1.1)
                response = client.get(url, timeout=90, allow_redirects=False)
                if response.status_code in (403, 429):
                    (ROOT / "stop").touch()
                if response.status_code != 200:
                    raise RuntimeError(f"HTTP {response.status_code} at {offset}")
                raw = response.content
            data = json.loads(raw)
            n = len(data["features"])
            if data["numberMatched"] != EXPECTED or n != min(LIMIT, EXPECTED - offset):
                raise ValueError("The NRW release or page size changed")
            if len({x["id"] for x in data["features"]}) != n:
                raise ValueError("Repeated feature ID in NRW page")
            if not path.exists() and not compressed.exists():
                tmp = path.with_suffix(".part")
                tmp.write_bytes(raw)
                tmp.replace(path)
            yield url, data, hashlib.sha256(raw).hexdigest()


def collect(dest):
    """Exclude response timestamps from the archive, preserving them in receipts."""
    tmp = dest.with_suffix(".partial")
    receipts = []
    with (
        zipfile.ZipFile(tmp, "w") as z,
        z.open(zipfile.ZipInfo("gebref.csv"), "w") as binary,
        io.TextIOWrapper(binary, encoding="utf-8", newline="") as out,
    ):
        emit = csv.writer(out, delimiter=";", lineterminator="\n").writerow
        emit(
            [
                "oid",
                "quality",
                "city",
                "district",
                "street",
                "house",
                "suffix",
                "lon",
                "lat",
                "effective",
            ]
        )
        for url, data, digest in pages():
            receipts.append([url, data["timeStamp"], len(data["features"]), digest])
            for item in data["features"]:
                p = item["properties"]
                point = item["geometry"]
                if point["type"] != "Point" or len(point["coordinates"]) != 2:
                    raise ValueError("Unexpected NRW geometry")
                emit(
                    [
                        item["id"],
                        p["qua"],
                        p["gmd"],
                        p["kreis"],
                        p["str"],
                        p["hnr"],
                        p["adz"],
                        *point["coordinates"],
                        p["datum"],
                    ]
                )
    (ROOT / "receipts.json").write_text(json.dumps(receipts, indent=2))
    tmp.replace(dest)


if __name__ == "__main__":
    collect(Path(".cache/NW.zip"))
