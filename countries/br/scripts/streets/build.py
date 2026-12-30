"""Create the fallback directory only from verified census aggregates."""

import duckdb
import json
import hashlib
import subprocess
import shutil
from pathlib import Path

source = Path(".cache/ipea/municipio_logradouro_numero_cep.parquet")
with source.open("rb") as f:
    if (
        hashlib.file_digest(f, "sha256").hexdigest()
        != "0b612a43438bc931d7424aa8c763145e0d48cc79abf279211a30da7cecc54036"
    ):
        raise ValueError("Unexpected source")
if shutil.disk_usage(".").free < 9_000_000_000:
    raise SystemExit("Insufficient disk space")
db = duckdb.connect(config={"threads": 3, "memory_limit": "5GB"})
db.execute(
    """create macro fold(s) as trim(regexp_replace(strip_accents(upper(s)), '[^A-Z0-9]+',' ','g'))"""
)
key = "name"
for a, b in json.loads(Path("src/spelling.json").read_text()).items():
    if not a.isalpha() or not b.isalpha():
        raise ValueError("Invalid replacement")
    key = f"replace({key},'{a}','{b}')"
db.execute(f"""
copy (
with streets as (
select estado uf,municipio city,logradouro street,count(*) support
from '{source}' group by all
), names as (
select uf,fold(city) city,fold(street) street,support,
regexp_replace(regexp_replace(fold(street),'^[A-Z]+ ',''),'(^| )(DA|DE|DO|DAS|DOS|E) ',' ','g') name
from streets
), keyed as (
select uf||'|'||city||'|'||regexp_replace({key},'[ AEIOUH]','','g') as k,*
from names where length(trim(name))>=4
union all
select uf||'|'||city||'|'||edge as k, names.*
from names, unnest(['<'||left(trim(name),4),'>'||right(trim(name),4)]) t(edge)
where length(trim(name))>=7 and not regexp_matches(name,'[0-9]')
)
select k,to_json(list(street order by support desc,street))::varchar v
from keyed group by k having count(*)<=64 order by k
) to '.cache/ipea/streets.parquet' (format parquet,row_group_size 8192)""")
print(
    db.execute(
        "select count(*),max(length(v)) from '.cache/ipea/streets.parquet'"
    ).fetchone(),
    flush=True,
)
db.close()
subprocess.run(
    ["../../../../worker/node_modules/.bin/sdb", "build"],
    cwd="scripts/streets",
    check=True,
)
if (
    Path("scripts/streets/src/sdb.generated.ts").read_bytes()
    != Path("src/sdb.generated.ts").read_bytes()
):
    raise ValueError("Directory schema changed")
