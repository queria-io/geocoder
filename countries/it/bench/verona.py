"""Verona matching control, using only numbered accesses in the observed release."""
import csv
import json
from pathlib import Path

root = Path(".cache")
panel = []
with (root / "verona.csv").open() as f:
    for row in csv.DictReader(f):
        if not row["NUM_CIV"].isdigit():
            continue
        suffix = row["ESP"]
        civic = row["NUM_CIV"] + ("/" + suffix if suffix else "")
        panel.append(dict(address=f"{row['NOME_VIA']} {civic}, Verona VR",
                          code="023091", lat=float(row["Y"]), lon=float(row["X"]),
                          kind="suffix" if suffix else "simple", source="verona"))
(root / "verona.json").write_text(json.dumps(panel))
