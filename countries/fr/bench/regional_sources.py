import hashlib
import shutil
import time
from pathlib import Path
from urllib.request import urlopen

root = Path(".cache/panel")
root.mkdir(exist_ok=True)
population = Path(".cache/research/flight.csv")
population.parent.mkdir(exist_ok=True)
if not population.exists():
    time.sleep(1.4)
    with urlopen(
        "https://static.data.gouv.fr/resources/carte-du-lidar-hd-de-lign-par-commune-date-du-vol-et-couverture-en-france/20260907-100628/date-acquisition-lidar-hd-par-commune.csv"
    ) as f:
        population.write_bytes(f.read())
print(population, hashlib.sha256(population.read_bytes()).hexdigest())
for template, path in [
    (
        "https://adresse.data.gouv.fr/data/ban/adresses/2023-06-07/csv/adresses-{}.csv.gz",
        "ban",
    ),
    (
        "https://cadastre.data.gouv.fr/data/etalab-cadastre/2026-06-01/geojson/departements/{}/cadastre-{}-parcelles.json.gz",
        "cad",
    ),
] + [
    (
        "https://cadastre.data.gouv.fr/data/etalab-cadastre/"
        + date
        + "/geojson/departements/{}/cadastre-{}-batiments.json.gz",
        date,
    )
    for date in ["2026-06-01", "2023-07-01"]
]:
    for d in ["974", "971", "53", "61", "08"] + (
        ["29"] if path in ["ban", "cad"] else []
    ):
        p = Path(".cache/panel/" + path + d + ".gz")
        if p.exists():
            print(p, hashlib.sha256(p.read_bytes()).hexdigest())
            continue
        time.sleep(1.4)
        with (
            urlopen(template.format(d, d), timeout=240) as f,
            p.with_suffix(".part").open("wb") as h,
        ):
            shutil.copyfileobj(f, h)
        p.with_suffix(".part").replace(p)
        print(p, hashlib.sha256(p.read_bytes()).hexdigest(), flush=True)
