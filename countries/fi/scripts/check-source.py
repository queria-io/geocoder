"""Check source identifiers without replacing any cached files."""

import json, time, urllib.request

for name, count in [("open_address", 3862373), ("open_building", 3822649)]:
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
