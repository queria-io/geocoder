"""Statistics Finland, municipal divisions 2026, CC BY 4.0."""

from pathlib import Path
import hashlib, json, time, urllib.request, csv

URL = "https://geo.stat.fi/geoserver/tilastointialueet/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=tilastointialueet:kunta1000k_2026&outputFormat=application%2Fjson&srsName=EPSG:4326"
path = Path(".cache/municipal.json")
if not path.exists():
    time.sleep(1.1)
    with urllib.request.urlopen(URL, timeout=90) as response:
        data = response.read()
    json.loads(data)
    path.write_bytes(data)
features = json.loads(path.read_bytes())["features"]
pairs = sorted(
    {
        (p["kunta"], p[k])
        for f in features
        for p in [f["properties"]]
        for k in ["nimi", "namn"]
        if p[k]
    }
)
digest = hashlib.sha256(json.dumps(pairs).encode()).hexdigest()
if digest != "a5d114cd3e93ef680f3b81b7a2939b854965cacbdac10cd2f6b1ad8531402e57":
    raise ValueError("Review changed municipal names " + digest)
with open(".cache/municipal.csv", "w", newline="") as out:
    csv.writer(out).writerows([("code", "label"), *pairs])
