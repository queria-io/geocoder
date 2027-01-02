"""Bridge current fiscal road names to BAN via the embedded commune and road identifiers."""

import sys
from pathlib import Path

import duckdb

root = Path(".cache")
folder = root / "aliases"
folder.mkdir(exist_ok=True)
db = duckdb.connect(config={"threads": 1, "memory_limit": "1200MB"})
db.execute(Path("macros/keys.sql").read_text())
files = []
for p in sorted((root / "points").glob("*.parquet")):
    if sys.argv[1:] and p.stem not in sys.argv[1:]:
        continue
    topo = root / "topo" / ("department=" + p.stem)
    if not topo.exists():
        continue
    out = folder / p.name
    files.append(str(out))
    if out.exists() and out.stat().st_mtime > max(
        q.stat().st_mtime
        for q in [p, Path(__file__), Path("macros/keys.sql"), *topo.glob("*.parquet")]
    ):
        continue
    tmp = out.with_suffix(".part")
    db.execute(f"""copy (
 with links as (select distinct code_insee c,upper(split_part(id,'_',2)) code_voie,
 code_postal z,nom_voie as street from '{p}'
 where upper(split_part(id,'_',1))=code_insee and length(split_part(id,'_',2))=4
 and code_postal is not null and nom_voie is not null),
 roads as (select code_dep||code_commune as c,code_voie,
 norm(concat_ws(' ',nature_de_voie,libelle)) as label,updated,source_row
 from read_parquet('{topo}/*.parquet',hive_partitioning=false)
 where annulation is null and code_type_topo='14' and libelle is not null),
 candidates as (select c,z,label,norm(street) as way,code_voie,updated,source_row
 from links join roads using(c,code_voie)
 qualify count(*) over(partition by c,z,label)=1)
 select 't/'||z||'/'||label as k,to_json(struct_pack(c:=c,way:=way,id:=code_voie,stamp:=updated,row_number:=source_row))::varchar as v
 from candidates where label<>way and label<>'')
 to '{tmp}' (format parquet,compression zstd)""")
    tmp.replace(out)
    print(p.stem, db.execute(f"select count(*) from '{out}'").fetchone()[0], flush=True)
if not files:
    raise ValueError("No fiscal inputs")
db.execute(
    "copy (select * from read_parquet(?)) to '.cache/aliases.parquet' (format parquet)",
    [files],
)
