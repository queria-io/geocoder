"""Pinned San Francisco base addresses for the isolated California build."""

import hashlib
import json
import time
import urllib.error
import urllib.request
from urllib.parse import urlencode

from download import SlowRedirect, root

KEY = "sf-eas"
DATA = "https://data.sf.gov/resource/3mea-di5p.json"
META = "https://data.sf.gov/api/views/3mea-di5p.json"
SOURCE = {
    "state": "CA",
    "county": "San Francisco",
    "code": "06075",
    "revision": 1798776651,
    "terms": "https://opendatacommons.org/licenses/pddl/1-0/",
    "credit": "City and County of San Francisco, Enterprise Addressing System (3mea-di5p, PDDL)",
    "number": "address_number",
    "suffix": "address_number_suffix",
    "street": "street_full_street_name",
    "city": "locality",
    "zip": "zip_code",
    "oid": "eas_baseid",
    "url": DATA,
}
FIELDS = "eas_baseid,address_number,address_number_suffix,street_full_street_name,zip_code,latitude,longitude,direct_source"


def fetch(url):
    stop = root / "stop-data.sf.gov"
    if stop.exists():
        raise RuntimeError("Source paused after HTTP denial")
    time.sleep(1.1)
    try:
        with urllib.request.build_opener(SlowRedirect).open(url, timeout=180) as f:
            return f.read()
    except urllib.error.HTTPError as e:
        if e.code in (403, 429):
            stop.touch()
        raise RuntimeError(f"DataSF HTTP {e.code}") from None


def feature(a):
    x, y = float(a["longitude"]), float(a["latitude"])
    if not (-122.53 < x < -122.35 and 37.70 < y < 37.84):
        raise ValueError("Review EAS extent")
    return {
        "attributes": dict(a, locality="San Francisco"),
        "geometry": {"x": x, "y": y},
    }


def pages(key, receipts, request=fetch):
    def read(url):
        data = request(url)
        receipts.append({"url": url, "sha256": hashlib.sha256(data).hexdigest()})
        return json.loads(data)

    def verify():
        m = read(META)
        if m.get("licenseId") != "PDDL" or m.get("rowsUpdatedAt") != SOURCE["revision"]:
            raise ValueError("Review EAS revision and terms")

    verify()
    n = int(
        read(DATA + "?" + urlencode({"$select": "count(*) as n", "$where": "1=1"}))[0][
            "n"
        ]
    )
    seen = set()
    for offset in range(0, n, 25000):
        rows = read(
            DATA
            + "?"
            + urlencode(
                {
                    "$select": FIELDS,
                    "$where": "1=1",
                    "$order": "eas_baseid",
                    "$limit": 25000,
                    "$offset": offset,
                }
            )
        )
        for a in rows:
            i = a["eas_baseid"]
            if not i or i in seen:
                raise ValueError("Invalid EAS identifier")
            seen.add(i)
            yield feature(a)
    if len(seen) != n or not n:
        raise ValueError("Incomplete EAS snapshot")
    verify()


if __name__ == "__main__":
    from open_points import build, sources

    sources[KEY] = SOURCE
    build(KEY, pages)
