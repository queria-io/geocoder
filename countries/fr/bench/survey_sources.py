"""Fetch closed-panel inputs at a conservative request rate. Stop on HTTP errors."""

import hashlib
import json
import time
from pathlib import Path
from urllib.request import urlretrieve

root = Path(".cache/roof")
root.mkdir(exist_ok=True, parents=True)
base = "https://static.data.gouv.fr/resources/demandes-de-valeurs-foncieres-geolocalisees/20261020-"
wfs = "https://data.grandlyon.com/geoserver/metropole-de-lyon/ows?SERVICE=WFS&VERSION=2.0.0&request=GetFeature&typename=metropole-de-lyon:"
files = {
    "full-2022.gz": (
        base + "114218/full-2022.csv.gz",
        "70f90b5c1d5f1e26c60b49c653214d9afdfec9cde8d695a51e7e074e2a71e008",
    ),
    "full-2023.gz": (
        base + "114336/full-2023.csv.gz",
        "272480643904c8c908e16181ab3161944c3bd9ee09f1a9bff46c001c893758cb",
    ),
    "full-2024.gz": (
        base + "114532/full-2024.csv.gz",
        "061a8adf779b29a799e7a753d30fe7bbc3ca393727a0ee128edc5015b5f1d52f",
    ),
    "sales.gz": (
        base + "114721/full-2025.csv.gz",
        "85854e21f21151e94748e6bf11657f801951854179f381b7f6abfeb9d80040a9",
    ),
    "../dvf.csv.gz": (
        base + "114825/full-2026-s1.csv.gz",
        "18f4c6a2e7cfe333e3561a6415389099b20d274a7cce5522227f2c9ab8c8afd9",
    ),
    "cad.json.gz": (
        "https://cadastre.data.gouv.fr/data/etalab-cadastre/2026-06-01/geojson/departements/69/cadastre-69-parcelles.json.gz",
        "cb02833f06de3c01ab33eb4b01a17595ff74919cb89b05fcaf92f35c91837852",
    ),
    "tiles.json": (
        wfs
        + "ima_gestion_images.imamnt2023laz500mcc46&outputFormat=application/json&SRSNAME=EPSG:4326",
        None,
    ),
}
for name, (url, expected) in files.items():
    p = root / name
    temp = p.with_suffix(".part")
    pending = not p.exists()
    if pending:
        time.sleep(1.25)
        urlretrieve(url, temp)
    with (temp if pending else p).open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    if expected and digest != expected:
        raise ValueError(name)
    if pending:
        temp.replace(p)
    print(name, digest)
tiles = json.loads((root / "tiles.json").read_text())
if len(tiles["features"]) != tiles["numberMatched"]:
    raise ValueError("Incomplete tile layer")
