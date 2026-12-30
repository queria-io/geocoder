"""Stratified replay panel, not independent truth. No external submissions."""

import json, hashlib
from pathlib import Path
import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "3GB"})
root = next(Path(".cache").glob("*/READY")).parent
panels = {"dev": [], "check": []}
for file in sorted(root.glob("province=*")):
    if file.name == "province=53":
        continue
    rows = db.sql(f"""
      select id_porpk,municipio,ine_mun,tipo_vial,nombre_via,numero,coalesce(extension,''),cod_postal,
      latitude,longitude,fuente_datos
      from '{file}/*.parquet'
      where tipo='Portal' and hash(id_porpk)%40=0 and regexp_full_match(numero,'[1-9][0-9]*')
      and regexp_full_match(cod_postal,'[0-9]{{5}}') and nombre_via is not null
      and tipo_vial is not null and municipio is not null
      order by hash(id_porpk,'es-2026'),id_porpk limit 200""").fetchall()
    for uid, city, ine, kind, street, num, suffix, cp, lat, lon, origin in rows:
        # Group a whole municipality to avoid splitting variants within it.
        tag = hashlib.sha256(("es-2026/" + ine).encode()).digest()
        group = "check" if tag[0] < 51 else "dev"
        for form in ["canonical", "without_postcode", "unit"]:
            label = kind + " " + street
            if form == "unit":
                label = (
                    {"CALLE": "C/", "AVENIDA": "Avda.", "PLAZA": "Pza."}.get(kind, kind)
                    + " "
                    + street.lower()
                )
            q = (
                label
                + " "
                + num
                + suffix
                + (", 2º B" if form == "unit" else "")
                + ", "
                + ("" if form == "without_postcode" else cp + " ")
                + city
            )
            panels[group].append(
                dict(
                    id=uid + "/" + form,
                    address=q,
                    ine_mun=ine,
                    latitude=lat,
                    longitude=lon,
                    source=str(origin),
                    form=form,
                )
            )
for name, rows in panels.items():
    data = json.dumps(rows, ensure_ascii=False).encode()
    Path(".cache/" + name + ".json").write_bytes(data)
    print(name, len(rows), hashlib.sha256(data).hexdigest())
