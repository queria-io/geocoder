"""Local stress and omission panels from development municipalities only."""

from pathlib import Path
import json, re

root = Path(".cache")
dev = json.loads((root / "dev.json").read_text())
stress = []
omitted = []
for i in range(1, 53):
    records = [
        r for r in dev if r["ine_mun"][:2] == f"{i:02}" and r["form"] == "canonical"
    ]
    for row in records[:10]:
        q = row["address"]
        m = re.search(r", (\d{5}) (.+)$", q)
        if not m:
            continue
        street = q[: m.start()]
        zip_, city = m.groups()
        forms = {
            "city_missing": street + ", " + zip_,
            "city_typo": street + ", " + zip_ + " " + city + "xx",
            "postal_conflict": street + ", 00000 " + city,
            "no_delimiter": street + " " + city,
            "building": street + ", Edificio Ejemplo, " + zip_ + " " + city,
        }
        for k, address in forms.items():
            stress.append(dict(row, id=row["id"] + "/" + k, address=address, form=k))
        if i not in (48, 52):
            omitted.append(row)
for name, data in [("stress", stress), ("omitted", omitted)]:
    (root / (name + ".json")).write_text(json.dumps(data))
    print(name, len(data))
