"""Insert recorded locality names into a separate, synthetic development panel."""

import hashlib
import json
from pathlib import Path

import duckdb

root = Path(".cache")
(ready,) = root.glob("*/READY")
db = duckdb.connect(config={"threads": 2, "memory_limit": "3GB"})
db.sql(Path("models/norm.sql").read_text())
rows = db.sql(f"""select id_porpk, poblacion, cod_postal, municipio, numero||coalesce(extension,'')
  from '{ready.parent}/*/*.parquet' where tipo='Portal' and norm(poblacion)<>''
  and norm(poblacion)<>norm(municipio) and id_porpk in
    (select split_part(id,'/',1) from '.cache/gaps.json')""").fetchall()
labels = {k: v for k, *v in rows}
assert len(labels) == len(rows)
panel = []
original = []
for a in json.loads((root / "gaps.json").read_text()):
    key = a["id"].split("/")[0]
    if key not in labels:
        continue
    label, zip_code, town, number = labels[key]
    end = ", " + zip_code + " " + town
    assert a["address"].endswith(" " + number + end)
    address = a["address"].removesuffix(end) + ", " + label + end
    panel.append(dict(a, address=address, form="locality", mask_number=number))
    original.append(a)
ids = {a["id"] for a in original}
assert len(ids) == len(labels)
for name, sample in [
    ("locality", panel),
    ("locality-gaps", panel),
    ("locality-original", original),
]:
    data = json.dumps(sample, ensure_ascii=False).encode()
    (root / (name + ".json")).write_bytes(data)
    print(
        name,
        len(sample),
        len({a["ine_mun"][:2] for a in sample}),
        hashlib.sha256(data).hexdigest(),
    )
for name, base in [("locality", "dev"), ("locality-gaps", "gaps")]:
    selected = [
        a
        for a in json.loads((root / (base + "-output.json")).read_text())
        if a["id"] in ids
    ]
    assert [a["id"] for a in selected] == [a["id"] for a in original]
    (root / (name + "-plain.json")).write_text(json.dumps(selected))
