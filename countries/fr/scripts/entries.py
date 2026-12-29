"""Project BAN into SDB input, one department at a time."""

import sys
from pathlib import Path

import duckdb

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
db.execute(Path("macros/keys.sql").read_text())
folder = Path(".cache/entries")
folder.mkdir(exist_ok=True)
files = []
for p in sorted(Path(".cache/points").glob("*.parquet")):
    if sys.argv[1:] and p.stem not in sys.argv[1:]:
        continue
    dest = folder / p.name
    files.append(str(dest))
    if dest.exists() and dest.stat().st_mtime > max(
        q.stat().st_mtime for q in [p, Path(__file__), Path("macros/keys.sql")]
    ):
        continue
    tmp = dest.with_suffix(".part")
    db.execute(f"""create or replace temp view pts as select *, norm(nom_voie) as way
      from read_parquet('{p}') where code_postal is not null and nom_voie is not null""")
    db.execute(f"""copy (
    with streets as (
    select code_postal as z, code_insee as c, nom_commune as town, nom_voie as street, way,
      min(nom_ancienne_commune) as old, min(libelle_acheminement) as delivery,
      min(department) as dep,min(updated) as stamp,
      list([concat_ws(' ',numero,rep),latitude::varchar,longitude::varchar,id,source_row::varchar,type_position] order by source_row) as pts
    from pts group by all)
    select 's/'||z||'/'||way as k, to_json(struct_pack(z:=z,c:=c,town:=town,street:=street,old:=old,delivery:=delivery,dep:=dep,stamp:=stamp,pts:=pts))::varchar as v
    from streets
    union all
    select distinct 'c/'||norm(label),to_json(code_postal)::varchar from
    (select code_postal,unnest([nom_commune,nom_ancienne_commune,libelle_acheminement]) as label from pts)
    where label is not null
    ) to '{tmp}' (format parquet,compression zstd)""")
    tmp.replace(dest)
    print(p.stem, flush=True)
if not files:
    raise ValueError("Unknown department")
db.execute(
    "copy (select * from read_parquet(?)) to '.cache/entries.parquet' (format parquet,compression zstd)",
    [files],
)
