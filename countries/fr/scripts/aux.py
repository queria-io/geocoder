"""Auxiliary SDB records for nearby points and way labels."""

from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
db.execute(Path("macros/keys.sql").read_text())
out = Path(".cache/aux")
out.mkdir(exist_ok=True)
files = []
for p in sorted(Path(".cache/points").glob("*.parquet")):
    dest = out / p.name
    files.append(str(dest))
    if dest.exists() and dest.stat().st_mtime > max(
        q.stat().st_mtime for q in [p, Path(__file__), Path("macros/keys.sql")]
    ):
        continue
    tmp = dest.with_suffix(".part")
    db.execute(f"""create or replace temp view pts as select * from read_parquet('{p}')
        where nom_voie is not null and code_postal is not null""")
    db.execute(f"""copy (
    select 'g/'||floor(latitude*200)::int||'/'||floor(longitude*200)::int as k,
    to_json(list([latitude::varchar,longitude::varchar,code_postal,nom_voie,department,source_row::varchar]))::varchar as v
    from pts group by 1
    union all
    select 'p/'||code_postal,
    to_json([nom_voie,code_insee,nom_commune,department,min(updated)::varchar,avg(latitude)::varchar,avg(longitude)::varchar,min(nom_afnor),min(nom_ancienne_commune)])::varchar
    from pts group by code_postal,nom_voie,code_insee,nom_commune,department
    ) to '{tmp}' (format parquet,compression zstd)""")
    tmp.replace(dest)
    print(p.stem, flush=True)
db.execute(
    "copy (select * from read_parquet(?)) to '.cache/aux.parquet' (format parquet,compression snappy)",
    [files],
)
