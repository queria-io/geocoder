import csv
import io
import zipfile
from pathlib import Path
from urllib.request import urlretrieve

z = Path(".cache/insee.zip")
if not z.exists():
    urlretrieve(
        "https://www.insee.fr/fr/statistiques/fichier/2521169/comparateur_csv.zip", z
    )
values = {}
with zipfile.ZipFile(z).open("comparateur.csv") as f:
    for row in csv.reader(io.TextIOWrapper(f), delimiter=";"):
        if (
            row[1] == "DEP"
            and row[3] == "2023"
            and row[5] in ("DWELLINGS", "POP")
            and row[6]
        ):
            values.setdefault(row[2], {})[row[5]] = float(row[6])
with open(".cache/coverage.csv", "w") as f:
    w = csv.writer(f)
    w.writerow(
        [
            "department",
            "population",
            "dwellings",
            "points",
            "distinct_addresses",
            "points_per_dwelling",
        ]
    )
    for r in csv.DictReader(Path(".cache/sources.csv").read_text().splitlines()):
        dep = r["department"]
        v = values.get(dep, {})
        w.writerow(
            [
                dep,
                v.get("POP"),
                v.get("DWELLINGS"),
                r["points"],
                r["addresses"],
                round(int(r["points"]) / v["DWELLINGS"], 4)
                if v.get("DWELLINGS")
                else None,
            ]
        )
