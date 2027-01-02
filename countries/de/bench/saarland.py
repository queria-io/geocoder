"""Independent INSPIRE building panel. Never read these files from the builder."""

import hashlib
import json
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

root = Path(".cache/sl")
root.mkdir(exist_ok=True, parents=True)
base = "https://geoportal.saarland.de/gdi-sl/inspirewfs_Adressen_Hauskoordinaten?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=ad:"
href = "{http://www.w3.org/1999/xlink}href"
receipts = {}


def pages(name, count):
    for i in range(count):
        suffix = str(i * 10000) if i else ""
        url = base + name + "&COUNT=10000" + ("&STARTINDEX=" + suffix if i else "")
        file = root / (name + suffix)
        if not file.exists():
            time.sleep(1.2)
            tmp = file.with_suffix(".part")
            subprocess.run(
                ["curl", "-fsS", "--max-time", "240", url, "-o", tmp], check=True
            )
            tmp.replace(file)
        tree = ET.parse(file).getroot()
        if not tree.tag.endswith("FeatureCollection"):
            raise ValueError(name)
        receipts[file.name] = [
            url,
            tree.get("timeStamp"),
            len(tree),
            hashlib.sha256(file.read_bytes()).hexdigest(),
        ]
        print(file.name, len(tree), flush=True)
        for member in tree:
            x = member[0]
            yield x.findtext(".//{*}localId"), x
        if len(tree) < 10000:
            break


names = {
    k: x.findtext(".//{*}text")
    for layer, n in [("AdminUnitName", 1), ("ThoroughfareName", 4)]
    for k, x in pages(layer, n)
}
post = {k: x.findtext(".//{*}postCode") for k, x in pages("PostalDescriptor", 1)}


def item(x):
    if not x.find(".//{*}specification").get(href, "").endswith("/building"):
        return
    if not x.find(".//{*}method").get(href, "").endswith("/byAdministrator"):
        return
    keys = [c.get(href).split("#")[-1] for c in x.findall("{*}component")]
    town = next(
        (
            k
            for k in keys
            if k.startswith("AdminUnitName_") and len(k.split("_")[1]) == 8
        ),
        None,
    )
    street = next(
        (names.get(k) for k in keys if k.startswith("ThoroughfareName_")), None
    )
    plz = next((post.get(k) for k in keys if k in post), None)
    number = "".join(
        a.findtext("{*}designator") or "" for a in x.findall(".//{*}LocatorDesignator")
    )
    if not (names.get(town) and street and plz and number):
        return
    assert x.find(".//{*}Point").get("srsName").endswith("4258")
    lat, lon = map(float, x.findtext(".//{*}pos").split())
    assert 49 < lat < 50 and 6 < lon < 8
    return {
        "state": "SL",
        "street": street,
        "number": number,
        "municipality": names[town],
        "plz": plz,
        "lat": lat,
        "lon": lon,
    }


rows = {}
for oid, x in pages("Address", 5):
    if r := item(x):
        rows[oid] = dict(oid=oid, **r)
(root / "receipts.json").write_text(json.dumps(receipts, indent=2))
for panel in ("sl-dev", "sl-check"):
    sample = [
        r
        for r in rows.values()
        if (
            "sl-check"
            if hashlib.sha256(("sl1:" + r["municipality"]).encode()).digest()[0] < 128
            else "sl-dev"
        )
        == panel
    ]
    path = root.parent / (panel + ".json")
    path.write_text(
        json.dumps(sorted(sample, key=lambda r: r["oid"]), ensure_ascii=False)
    )
    print(
        panel,
        len(sample),
        len({r["municipality"] for r in sample}),
        hashlib.sha256(path.read_bytes()).hexdigest(),
    )
