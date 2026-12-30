from collections import Counter
import json
import urllib.request
import hashlib
import time
from pathlib import Path
from urllib.parse import urlencode

url = "https://geo.brest-metropole.fr/arcgis/rest/services/public/GPB_D3D/MapServer/1011004"

root = Path(".cache/brest")
root.mkdir(exist_ok=True)


def get(key, **params):
    path = root / (key + ".json")
    if not path.exists():
        time.sleep(1.4)
        data = urllib.request.urlopen(
            url + "/query?" + urlencode(dict(where="1=1", **params)), timeout=120
        ).read()
        if "error" in json.loads(data):
            raise ValueError(json.loads(data)["error"])
        path.write_bytes(data)
    print(key, hashlib.sha256(path.read_bytes()).hexdigest(), flush=True)
    return json.loads(path.read_bytes())


total = get("count", f="json", returnCountOnly="true")["count"]
expected = Counter(get("ids", f="json", returnIdsOnly="true")["objectIds"])
if sum(expected.values()) != total:
    raise ValueError("Source changed")
seen = Counter()
duplicates = {}
for start in range(0, total, 2000):
    rows = get(
        str(start),
        f="geojson",
        outFields="OBJECTID",
        orderByFields="OBJECTID ASC",
        returnZ="false",
        outSR=4326,
        resultOffset=start,
        resultRecordCount=2000,
    )["features"]
    seen.update(x["properties"]["OBJECTID"] for x in rows)
    for row in rows:
        oid = row["properties"]["OBJECTID"]
        if expected[oid] > 1 and duplicates.setdefault(oid, row) != row:
            raise ValueError("Conflicting roof shapes")
    if len(rows) != min(2000, total - start):
        raise ValueError("incomplete page")
if seen != expected:
    raise ValueError("Missing IDs")
print(total, len(seen))
