"""Index only numbers with multiple released locality or CEP groups."""

import hashlib, json, shutil, subprocess, time
from pathlib import Path
import duckdb

base = Path(".cache/ipea")
file = "municipio_logradouro_numero_cep_localidade.parquet"
sha = "b9acdacbc43e1795843ecadf040799f59f0c88afda1d243e30c79c1961948259"
source = base / file
root = base / "districts"
root.mkdir(exist_ok=True, parents=True)


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def reserve():
    if shutil.disk_usage(root).free < 9_000_000_000:
        raise SystemExit("Insufficient free space")


reserve()
if not source.exists():
    part = source.with_suffix(".part")
    subprocess.run(
        [
            "curl",
            "-fsSL",
            "-o",
            str(part),
            "https://github.com/ipea/padronizacao_cnefe/releases/download/v0.5.0/"
            + file,
        ],
        check=True,
    )
    if digest(part) != sha:
        raise ValueError("Unexpected release")
    part.replace(source)
if digest(source) != sha:
    raise ValueError("Unexpected release")
db = duckdb.connect(config={"memory_limit": "6GB", "threads": 3})
db.execute(
    f"create view points as select *,file_row_number+1 as line from read_parquet('{source}',file_row_number=true)"
)
db.execute(
    "create macro fold(s) as trim(regexp_replace(strip_accents(upper(s)), '[^A-Z0-9]+',' ','g'))"
)
states = db.execute(
    """select estado,count(*),count(distinct code_muni),count(localidade),sum(n_casos),countif(numero>0 and lat between -34 and 6 and lon between -74 and -28 and regexp_full_match(cep,'[0-9]{5}-[0-9]{3}')) from points group by estado order by 2"""
).fetchall()
if len(states) != 27 or [sum(row[i] for row in states) for i in range(1, 6)] != [
    50225509,
    5570,
    50223463,
    80509607,
    50225509,
]:
    raise ValueError("Unexpected national coverage")
version = digest(Path(__file__))
for uf, *counts in states:
    reserve()
    part = root / (uf + ".parquet")
    checkpoint = part.with_suffix(".json")
    if checkpoint.exists() and part.exists():
        saved = json.loads(checkpoint.read_text())
        if saved["version"] == version and saved["sha256"] == digest(part):
            continue
    start = time.monotonic()
    db.execute(f"""copy (
    with repeated as (
      select municipio,logradouro,numero,localidade,cep,lat,lon,n_casos,desvio_metros,line,code_muni from points where estado='{uf}'
      qualify count(*) over(partition by code_muni,logradouro,numero)>1
    )
    select '{uf}|'||fold(municipio)||'|'||fold(logradouro)||'|'||numero::varchar as k,
    to_json(list(json_array(fold(localidade),cep,round(lat::double*1e6)::int,round(lon::double*1e6)::int,n_casos,round(desvio_metros)::int,line,code_muni) order by line))::varchar as v
    from repeated where length(fold(localidade))>0 group by k order by k
    ) to '{part}' (format parquet)""")
    keys, largest = db.execute(
        f"select count(*),max(length(v)) from '{part}'"
    ).fetchone()
    checkpoint.write_text(
        json.dumps(
            dict(
                version=version,
                sha256=digest(part),
                uf=uf,
                records=counts[0],
                keys=keys,
                largest=largest,
                seconds=round(time.monotonic() - start, 2),
            )
        )
    )
    print(uf, keys, largest, flush=True)
parts = [str(root / (row[0] + ".parquet")) for row in states]
db.execute(
    f"copy (select * from read_parquet({parts}) order by k) to '{base}/districts.parquet' (format parquet,row_group_size 8192)"
)
db.close()
subprocess.run(
    ["../../../../worker/node_modules/.bin/sdb", "build"],
    cwd="scripts/districts",
    check=True,
)
if (
    Path("scripts/districts/src/sdb.generated.ts").read_bytes()
    != Path("src/sdb.generated.ts").read_bytes()
):
    raise ValueError("Unexpected schema")
