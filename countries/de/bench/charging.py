"""Address-only coverage test. No coordinates, operators or contact fields."""

import csv
import hashlib
import json
import re
import sys
from pathlib import Path

file = Path(sys.argv[1])
with file.open("rb") as source:
    assert (
        hashlib.file_digest(source, "sha256").hexdigest()
        == "99a321c3ae6014b97be267282f8d15a98333d47d9bf373b8fefd4248135ae43d"
    )
cities = {
    "Wesel": "NW",
    "Frankfurt am Main": "HE",
    "Hannover": "NI",
    "Mainz": "RP",
    "Rostock": "MV",
    "Dresden": "SN",
    "Erfurt": "TH",
    "Hamburg": "HH",
}
groups = {k: set() for k in [*cities.values(), "central"]}
with file.open(encoding="utf-8-sig", newline="") as f:
    for _ in range(10):
        next(f)
    for row in csv.DictReader(f, delimiter=";"):
        city = row["Ort"]
        if city not in cities:
            continue
        state = cities[city]
        street, number, zip_code = row["Straße"], row["Hausnummer"], row["Postleitzahl"]
        if (
            not street
            or not re.fullmatch(r"\d+[a-zA-Z]?", number)
            or not re.fullmatch(r"\d{5}", zip_code)
        ):
            continue
        line = (street, number, zip_code, city)
        groups[state].add(line)
        if state == "HE" and zip_code in ("60311", "60313"):
            groups["central"].add(line)
for name, rows in groups.items():
    data = [
        {"street": s, "number": n, "plz": z, "municipality": c}
        for s, n, z, c in sorted(rows)
    ]
    p = Path(".cache", f"charge-{name}.json")
    p.write_text(json.dumps(data, ensure_ascii=False))
    print(name, len(data), hashlib.sha256(p.read_bytes()).hexdigest())
