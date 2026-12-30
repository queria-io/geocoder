"""Offline geocodebr comparator for the Rio development split."""

import os
import importlib
import json
from pathlib import Path

os.environ["ENDERECOBR_MODELO_SEM_DOWNLOAD"] = "1"
import duckdb
import pyarrow as pa
from geocodebr import definir_campos, geocode

base = Path(".cache/control")
folder = base / "rio" / "geocodebr_data_release_v0.5.0"
folder.mkdir(exist_ok=True, parents=True)
con = duckdb.connect(config={"memory_limit": "4GB", "threads": 2})
for src in base.glob("*.parquet"):
    con.execute(
        f"copy (select * from '{src}' where code_muni=3304557) to '{folder / src.name}' (format parquet)"
    )
con.close()
module = importlib.import_module("geocodebr.geocode")
create = module.create_geocodebr_db


def bounded(**kw):
    c = create(**kw)
    c.execute("set memory_limit='6GB'")
    return c


module.create_geocodebr_db = bounded
module.download_cnefe = lambda *args, **kw: folder.parent.resolve()
rows = []
for i, line in enumerate(Path(".cache/rio/dev.jsonl").read_text().splitlines()):
    street, num, region = json.loads(line)["address"].rsplit(", ", 2)
    city, uf = region.split(" - ")
    rows.append(dict(idx=i, street=street, num=num, city=city, uf=uf))
out = geocode(
    pa.Table.from_pylist(rows),
    campos_endereco=definir_campos(
        estado="uf", municipio="city", logradouro="street", numero="num"
    ),
    resultado_completo=True,
    verboso=False,
    n_cores=2,
)
print(out.column_names)
assert sorted(out["idx"].to_pylist()) == list(range(len(rows)))
(base / "predictions.json").write_text(
    json.dumps(
        out.select(
            [
                "idx",
                "lat",
                "lon",
                "tipo_resultado",
                "municipio_encontrado",
                "estado_encontrado",
            ]
        ).to_pylist(),
        allow_nan=False,
    )
)
