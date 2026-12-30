"""Street aggregates for requests with an explicit locality or postal code."""

import hashlib
from pathlib import Path
import shutil
import subprocess
import duckdb

root = Path(".cache/ipea")
file = "municipio_logradouro_cep_localidade.parquet"
sha = "fd0f43259b45e2e20ad3aaedd7f78a2f9301bcd2634eec0e2398b1260854b86e"
source = root / file
root.mkdir(exist_ok=True, parents=True)
if shutil.disk_usage(root).free < 9_000_000_000:
    raise SystemExit("Insufficient free space")
path = source if source.exists() else source.with_suffix(".part")
if path != source:
    subprocess.run(
        [
            "curl",
            "-fsSL",
            "-o",
            str(path),
            "https://github.com/ipea/padronizacao_cnefe/releases/download/v0.5.0/"
            + file,
        ],
        check=True,
    )
with path.open("rb") as f:
    if hashlib.file_digest(f, "sha256").hexdigest() != sha:
        raise ValueError("Unexpected Ipea release")
if path != source:
    path.replace(source)
db = duckdb.connect(config={"memory_limit": "5GB", "threads": 2})
db.execute(
    f"create view p as select *,file_row_number+1 as line from read_parquet('{source}',file_row_number=true)"
)
if db.execute(
    """select count(*),count(distinct estado),count(distinct code_muni),sum(n_casos),count(localidade),countif(regexp_full_match(cep,'[0-9]{5}-[0-9]{3}') and lat between -34 and 6 and lon between -74 and -28 and desvio_metros>=0 and n_casos>0 and length(logradouro)>0) from p"""
).fetchone() != (3993584, 27, 5570, 103412454, 3992932, 3993584):
    raise ValueError("Coverage changed")
db.execute(
    """create macro fold(s) as trim(regexp_replace(strip_accents(upper(s)), '[^A-Z0-9]+',' ','g'))"""
)
# Keep competing groups until the query has applied all supplied fields.
db.execute("""copy (
with keyed as (select estado||'|'||fold(municipio)||'|'||fold(logradouro) k,fold(localidade) district,replace(cep,'-','') postal,lat,lon,n_casos,desvio_metros,line,code_muni from p)
select k,to_json(list(json_array(district,postal,lat,lon,n_casos,desvio_metros,line,code_muni) order by line))::varchar v
from keyed group by k having count(*)<=64 and bool_or(n_casos>=2 and desvio_metros<=50) order by k
) to '.cache/ipea/clusters.parquet' (format parquet,row_group_size 8192)""")
print(
    db.execute(
        "select count(*),max(length(v)) from '.cache/ipea/clusters.parquet'"
    ).fetchone(),
    flush=True,
)
db.close()
subprocess.run(
    ["../../../../worker/node_modules/.bin/sdb", "build"],
    cwd="scripts/clusters",
    check=True,
)
if (
    Path("scripts/clusters/src/sdb.generated.ts").read_bytes()
    != Path("src/sdb.generated.ts").read_bytes()
):
    raise ValueError("Cluster schema changed")
