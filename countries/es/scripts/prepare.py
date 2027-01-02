"""Materialize the pinned CartoCiudad exchange table, one partition per province."""

from pathlib import Path
import hashlib, shutil, subprocess, zipfile
import duckdb

URL = "https://data.openaddresses.io/cache/uploads/jeffdefacto/2026-11-11-5r8yr/es_addresses.csv.zip"
SHA = "8c4f6121c4493faa0d56a3f5363b372191fb97b88f7ac4d1a1d3717092742d82"
root = Path(".cache")
root.mkdir(exist_ok=True)
archive = root / "es.zip"
if shutil.disk_usage(root).free < 11 * 2**30:
    raise SystemExit("Insufficient staging space")
if not archive.exists():
    part = archive.with_suffix(".part")
    subprocess.run(["curl", "-fsSL", "--max-redirs", "3", URL, "-o", part], check=True)
    part.replace(archive)
with archive.open("rb") as f:
    if hashlib.file_digest(f, "sha256").hexdigest() != SHA:
        raise ValueError("Unreviewed archive revision")
db = duckdb.connect(config={"threads": 4, "memory_limit": "6GB"})
out = root / SHA
if (out / "READY").exists() and (root / "coverage.csv").exists():
    raise SystemExit(0)
if not (out / "EXTRACTED").exists():
    with zipfile.ZipFile(archive) as z:
        if z.getinfo("es_addresses.csv").file_size != 3525179088:
            raise ValueError("Unexpected member")
        z.extract("es_addresses.csv", root)
    db.sql(f"""copy (
      select X::double as longitude,Y::double as latitude,id_porpk,tipo,tipo_vial,nombre_via,
      numero,extension,id_pob,poblacion,cod_postal,ine_mun,municipio,provincia,
      comunidad_autonoma,fuente_datos,fecha_modificacion,'{SHA}' as archive_sha256,
      left(ine_mun,2) as province
      from read_csv('.cache/es_addresses.csv',header=true,all_varchar=true)
    ) to '{out}' (format parquet, partition_by(province),compression zstd,overwrite)""")
    (root / "es_addresses.csv").unlink()
    (out / "EXTRACTED").touch()
db.sql(
    f"create view p as select * from read_parquet('{out}/*/*.parquet',hive_types={{'province':varchar}})"
)
print(
    db.sql(
        "select tipo,count(*),count(distinct ine_mun),count(cod_postal),count(id_porpk),count(nombre_via),min(latitude),max(latitude),min(longitude),max(longitude) from p group by tipo"
    ).fetchall(),
    flush=True,
)
db.sql("""copy (with codes as (
select provincia,min(province) as code from p where province <> '53' group by provincia
having count(distinct province)=1
), mapped as (
select p.* exclude(province),case when province='53' then code else province end province
from p left join codes using(provincia))
select province,count(*) points,count(distinct (ine_mun,tipo,tipo_vial,nombre_via,numero,extension)) addresses,
count(*) filter(tipo!='Portal') markers,count(distinct ine_mun) municipalities,
count(*) filter(latitude is null or longitude is null or latitude not between 27 and 44 or longitude not between -19 and 5 or id_porpk is null) invalid
from mapped group by province order by province) to '.cache/coverage.csv' (header)""")
rows = db.sql("from '.cache/coverage.csv'").fetchall()
if len(rows) != 52 or sum(x[1] for x in rows) != 15662297 or any(x[-1] for x in rows):
    raise ValueError("Inspect coverage.csv")
(out / "READY").touch()
