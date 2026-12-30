"""Pin and materialize the IGN settlement gazetteer independently of search."""

import hashlib
import shutil
import time
import urllib.request
from pathlib import Path

import duckdb

URL = "https://raw.githubusercontent.com/OSM-es/validador-ine/a9ff1cedf3efe8ecb217d5b2bc24836035488770/ENTIDADES.2025.csv"
SHA = "56c865780d49970a5a8e9b88beb362565a6fcad7b1140bff895956eccf49a3dd"
root = Path(".cache/ngmep")


def materialize():
    root.mkdir(parents=True, exist_ok=True)
    if shutil.disk_usage(root).free < 6 * 2**30:
        raise OSError("Insufficient free space")
    path = root / "ENTIDADES.2025.csv"
    tmp = path.with_suffix(".part")
    if not path.exists():
        time.sleep(1.1)
        with urllib.request.urlopen(URL, timeout=90) as src, tmp.open("wb") as f:
            shutil.copyfileobj(src, f)
    with (path if path.exists() else tmp).open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != SHA:
            raise ValueError("Unexpected gazetteer revision")
    if not path.exists():
        tmp.replace(path)
    db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
    db.sql(f"""create table g as select codigoine, nombre,cod_prov,provincia,tipo,
        poblacion::int poblacion,inemuni,hoja_mtn25,
        replace(longitud_etrs89_regcan95,',','.')::double longitud_etrs89_regcan95,
        replace(latitud_etrs89_regcan95,',','.')::double latitud_etrs89_regcan95,
        origencoor,replace(altitud,',','.')::double altitud,origenaltitud,
        suprimida_ine::int suprimida_ine,discrepante_ine::int discrepante_ine,
        '{SHA}' as source_sha256
        from read_csv('{path}',delim=';',header=true,all_varchar=true,normalize_names=true)""")
    stats = db.sql("""select count(*),count(distinct codigoine),count(distinct inemuni),count(distinct cod_prov),
        count(*) filter(left(codigoine,5)<>inemuni or left(inemuni,2)<>cod_prov) from g""").fetchall()
    if stats != [(153950, 153950, 8132, 52, 0)]:
        raise ValueError("Unexpected national gazetteer counts")
    db.sql(
        f"copy (from g order by codigoine) to '{root}/next.parquet' (format parquet, compression zstd)"
    )
    (root / "next.parquet").replace(root / "entidades.parquet")
    print(stats)


def build():
    db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
    db.sql(Path("models/norm.sql").read_text())
    db.sql(Path("models/ngmep.sql").read_text())
    print(db.sql("select count(*),count(distinct k) from gazetteer").fetchall())
    db.sql(
        f"copy (from gazetteer order by k,v) to '{root}/entries.part' (format parquet)"
    )
    (root / "entries.part").replace(root / "entries.parquet")


if __name__ == "__main__":
    materialize()
    build()
