"""Check source identifiers without replacing any cached files."""

from pathlib import Path
import json, os, time, urllib.request

addresses = 3862373
if os.getenv("RYHTI_DIRECT") == "1":
    addresses = json.loads(Path("models/ryhti-pages.json").read_text())["count"]

for name, count in [("open_address", addresses), ("open_building", 3822649)]:
    time.sleep(1.2)
    url = (
        "https://paikkatiedot.ymparisto.fi/geoserver/ryhti_building/ogc/features/v1/collections/"
        + name
        + "/items?f=application%2Fjson&limit=1"
    )
    with urllib.request.urlopen(url, timeout=60) as response:
        current = json.load(response)["numberMatched"]
    print(
        name,
        "live",
        current,
        "pinned",
        count,
        "review required" if current != count else "same count, verify hashes",
    )
