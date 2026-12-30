"""Swap only the explicit locality in canonical development inputs."""

import hashlib
import json
from pathlib import Path

import duckdb

root = Path(".cache")
(ready,) = root.glob("*/READY")
db = duckdb.connect(config={"threads": 2, "memory_limit": "3GB"})
db.sql(Path("models/norm.sql").read_text())
db.sql(f"create view p as from '{ready.parent}/*/*.parquet'")
db.sql("""create temp table targets as select id_porpk,ine_mun,municipio,cod_postal,poblacion,id_pob from p
where id_porpk in (select split_part(id,'/',1) from '.cache/locality.json')""")
db.sql("""create temp table labels as select distinct ine_mun,cod_postal,poblacion,id_pob
from p where tipo='Portal' and id_pob is not null and norm(poblacion)<>'' and norm(poblacion)<>norm(municipio)
and (ine_mun,cod_postal) in (select (ine_mun,cod_postal) from targets)""")
rows = db.sql("""select t.id_porpk,t.poblacion,t.municipio,t.cod_postal,t.id_pob,l.poblacion
from targets t join labels l using (ine_mun,cod_postal)
where t.id_pob<>l.id_pob and norm(t.poblacion)<>norm(l.poblacion)
qualify row_number() over(partition by t.id_porpk order by
sha256('es-swap-1/'||t.id_porpk||'/'||l.id_pob),l.poblacion)=1""").fetchall()
choices = {k: v for k, *v in rows}
panel = []
for row in json.loads((root / "locality.json").read_text()):
    key = row["id"].split("/")[0]
    if key not in choices:
        continue
    label, city, zip_code, place, other = choices[key]
    tail = ", " + zip_code + " " + city
    end = ", " + label + tail
    assert row["address"].endswith(end)
    base = row["address"].removesuffix(end) + ", "
    for form, alternative in [("sibling", other), ("unseen", label + " ZZPruebaZZ")]:
        panel.append(
            dict(
                row,
                id=row["id"] + "/" + form,
                form=form,
                address=base + alternative + tail,
                expected_place=place,
            )
        )
data = json.dumps(panel, ensure_ascii=False).encode()
(root / "swaps.json").write_bytes(data)
print(
    len(panel), len({x["ine_mun"][:2] for x in panel}), hashlib.sha256(data).hexdigest()
)
