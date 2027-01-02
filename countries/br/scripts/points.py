"""Build one state at a time from the unmodified, attributed Ipea release."""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import duckdb

ROOT = Path(".cache/ipea")
FILE = "municipio_logradouro_numero_cep.parquet"
SHA = "0b612a43438bc931d7424aa8c763145e0d48cc79abf279211a30da7cecc54036"
URL = f"https://github.com/ipea/padronizacao_cnefe/releases/download/v0.5.0/{FILE}"
ROOT.mkdir(exist_ok=True, parents=True)
source = ROOT / FILE


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def reserve():
    if shutil.disk_usage(ROOT).free < 9_000_000_000:
        raise SystemExit("Need 4 GB of working space in addition to the 5 GB reserve")


reserve()
if not source.exists():
    tmp = source.with_suffix(".part")
    subprocess.run(
        [
            "curl",
            "--fail",
            "--silent",
            "--show-error",
            "--location",
            "--output",
            str(tmp),
            URL,
        ],
        check=True,
    )
    if digest(tmp) != SHA:
        raise SystemExit("Release changed. Review the new source before proceeding.")
    tmp.replace(source)
if digest(source) != SHA:
    raise SystemExit("Invalid Ipea release digest")

db = duckdb.connect(config={"memory_limit": "6GB", "threads": 3})
db.execute(f"""create view points as select *, file_row_number+1 as source_row
from read_parquet('{source}', file_row_number=true)""")
db.execute("""create temp table coverage as
select estado, count(*) as records,count(distinct code_muni) as cities,
sum(n_casos) as observations, countif(numero>0 and length(logradouro)>0 and
 latitude between -34 and 6 and lon between -74 and -28 and
 regexp_full_match(cep,'[0-9]{5}-[0-9]{3}') and n_casos>0 and desvio_metros>=0) as valid
from (select *,lat as latitude from points) group by 1 order by 1""")
if db.execute(
    "select count(*),sum(records),sum(cities),sum(valid) from coverage"
).fetchone() != (27, 49706450, 5570, 49706450):
    print(db.execute("select * from coverage where valid<>records").fetchall())
    raise SystemExit("Unexpected point coverage")
db.execute("copy coverage to '.cache/ipea/coverage.csv' (header)")
db.execute(
    """create macro fold(s) as trim(regexp_replace(strip_accents(upper(s)), '[^A-Z0-9]+',' ','g'))"""
)
states = dict(
    db.execute("select estado,records from coverage order by records").fetchall()
)
version = [
    digest(p)
    for p in [
        Path(__file__),
        Path("sdb.config.ts"),
        Path("package-lock.json"),
        Path("../../worker/package.json"),
    ]
]
for uf in sys.argv[1:] or states:
    if uf not in states:
        raise SystemExit("Unknown state")
    reserve()
    checkpoint = ROOT / (uf + ".done")
    target = Path("public") / uf / "data"
    if checkpoint.exists():
        saved = json.loads(checkpoint.read_text())
        if saved["version"] == version and all(
            (target / name).is_file() and digest(target / name) == sha
            for name, sha in saved["files"].items()
        ):
            print(uf, "verified", flush=True)
            continue
    start = time.monotonic()
    out = ROOT / (uf + ".parquet")
    db.execute(f"""copy (
    with keyed as (
       select fold(municipio)||'|'||fold(logradouro)||'|'||(numero//500)::varchar as k,
       code_muni,numero,replace(cep,'-','')::int as postal,
       round(lat::double*1000000)::int as y,round(lon::double*1000000)::int as x,
       n_casos,round(desvio_metros)::int as spread,source_row from points where estado='{uf}'
    )
    select k,to_json(list([numero,postal,y,x,n_casos,spread,source_row,code_muni] order by numero,source_row))::varchar as v
    from keyed group by k order by k
    ) to '{out}' (format parquet,row_group_size 8192)""")
    count, max_bytes = db.execute(
        f"select count(*),max(length(v)) from '{out}'"
    ).fetchone()
    subprocess.run(
        ["../../worker/node_modules/.bin/sdb", "build"],
        env={**os.environ, "BR_UF": uf},
        check=True,
    )
    manifest = json.loads((target / "manifest.json").read_text())
    files = {
        str(p.relative_to(target)): digest(p) for p in target.rglob("*") if p.is_file()
    }
    report = {
        "version": version,
        "files": files,
        "records": states[uf],
        "keys": count,
        "max_bytes": max_bytes,
        "bytes": manifest["bytes"],
        "seconds": round(time.monotonic() - start, 2),
    }
    checkpoint.write_text(json.dumps(report))
    print(
        uf,
        states[uf],
        count,
        max_bytes,
        manifest["bytes"],
        report["seconds"],
        flush=True,
    )
    out.unlink()
