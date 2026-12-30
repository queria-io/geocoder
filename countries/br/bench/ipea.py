"""Offline geocodebr comparator for municipal panels."""

import os
import hashlib
import importlib
import json
from pathlib import Path

os.environ["ENDERECOBR_MODELO_SEM_DOWNLOAD"] = "1"
import duckdb
import pyarrow as pa
from geocodebr import definir_campos, geocode

base = Path(".cache/control")
sp = "SP_SPLIT" in os.environ
city_id = 3550308 if sp else 3304557
panel = "sp" if sp else "rio"
folder = base / panel / "geocodebr_data_release_v0.5.0"
folder.mkdir(exist_ok=True, parents=True)
con = duckdb.connect(config={"memory_limit": "4GB", "threads": 2})
digests = {
    "municipio": "f94a545fdab4956aa559b9aafee0b25a39f59d9d85974ae5a382504cc93467ab",
    "municipio_logradouro_localidade": "73c382e4384f3961207c476ae9e7b207361842dd1c8b4f588648e5b025fdcb13",
    "municipio_logradouro_numero_localidade": "4439e8dfedf37be5b26c80da7079f93e9045be670b0fb9abb2c69ab7b3720d34",
}
bairro = not sp and os.getenv("RIO_SPLIT") in (
    "bairro-dev",
    "bairro",
    "offset",
    "bridge",
    "lane",
    "cross",
)
if sp or bairro:
    digests.update(
        municipio_localidade="fbf1c8a6b6804aa12899d67e4073c66cd88c68ce3012eed9ae2af39452a45495",
        municipio_logradouro_cep_localidade="fd0f43259b45e2e20ad3aaedd7f78a2f9301bcd2634eec0e2398b1260854b86e",
        municipio_logradouro_numero_cep_localidade="b9acdacbc43e1795843ecadf040799f59f0c88afda1d243e30c79c1961948259",
    )
for name, expected in digests.items():
    src = (
        Path(".cache/ipea")
        if name
        in (
            "municipio_logradouro_numero_cep_localidade",
            "municipio_logradouro_cep_localidade",
        )
        else base
    ) / (name + ".parquet")
    with src.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != expected:
            raise ValueError("Incorrect control file")
    con.execute(
        f"copy (select * from '{src}' where code_muni={city_id}) to '{folder / src.name}' (format parquet)"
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
split = os.getenv("SP_SPLIT" if sp else "RIO_SPLIT", "dev")
if split not in ("dev", "check", "extra") and not (
    not sp
    and split
    in (
        "lowrise",
        "refresh",
        "bairro-dev",
        "bairro",
        "offset",
        "bridge",
        "lane",
        "cross",
    )
):
    raise ValueError("Unknown split")
rows = []
for i, line in enumerate(
    Path(f".cache/{panel}/{split}.jsonl").read_text().splitlines()
):
    street, num, region = json.loads(line)["address"].rsplit(", ", 2)
    city, uf = region.split(" - ")
    rows.append(
        dict(
            idx=i,
            street=street,
            num=num,
            district=json.loads(line).get("district"),
            city=city,
            uf=uf,
        )
    )
for mode in ["plain", "district"] if sp or bairro else ["plain"]:
    out = geocode(
        pa.Table.from_pylist(rows),
        campos_endereco=definir_campos(
            estado="uf",
            municipio="city",
            logradouro="street",
            numero="num",
            localidade="district" if mode == "district" else None,
        ),
        resultado_completo=True,
        verboso=False,
        n_cores=2,
    )
    print(out.column_names)
    assert sorted(out["idx"].to_pylist()) == list(range(len(rows)))
    (
        base
        / (
            f"sp-{split}-{mode}.json"
            if sp
            else f"{split}-district.json"
            if mode == "district"
            else f"{split}.json"
        )
    ).write_text(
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
