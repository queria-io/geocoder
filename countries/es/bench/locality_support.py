"""Count alternative sources of evidence for previously lost locality answers."""

import json
from collections import Counter
from pathlib import Path

import duckdb

root = Path(".cache")
(ready,) = root.glob("*/READY")


def load(s):
    return json.loads((root / f"locality-gaps{s}.json").read_text())


targets = []
for ref, old, scoped in zip(load(""), load("-plain"), load("-m"), strict=True):
    assert ref["id"] == old["id"] == scoped["id"]
    if old["results"] and not scoped["results"]:
        targets.append((ref["id"].split("/")[0],))
db = duckdb.connect(config={"memory_limit": "3GB", "threads": 2})
db.sql(Path("models/norm.sql").read_text())
db.execute("create temp table ids(target varchar)")
db.executemany("insert into ids values (?)", targets)
db.sql(f"create view p as from '{ready.parent}/*/*.parquet'")
db.sql("create temp table cases as select * from p join ids on id_porpk=target")
rows = db.sql("""select c.target,
 count(*) filter(p.cod_postal=c.cod_postal and norm(p.nombre_via)=norm(c.nombre_via)),
 count(*) filter(p.cod_postal<>c.cod_postal and norm(p.nombre_via)=norm(c.nombre_via)),
 count(*) filter(p.cod_postal=c.cod_postal and norm(p.nombre_via)<>norm(c.nombre_via)),
 count(distinct p.nombre_via) filter(p.cod_postal=c.cod_postal and norm(p.nombre_via)<>norm(c.nombre_via))
 from cases c left join p on c.ine_mun=p.ine_mun and p.id_pob=c.id_pob and p.tipo='Portal'
 and p.id_porpk<>c.target group by c.target""").fetchall()
assert len(rows) == len(targets)
stats = Counter(lost=len(rows))
for _, same, other, n, k in rows:
    stats["same_street_postcode"] += same > 0
    stats["other_postcode_same_street"] += other > 0
    stats["other_street"] += n > 0
    stats["two_other_streets"] += k >= 2
    stats["two_other_points"] += n >= 2
for key, count in db.sql("""select 'ine_street',count(distinct target) from cases c
 join '.cache/ine/vias.parquet' v on c.ine_mun=v.ine_mun and norm(c.nombre_via)=norm(v.nvia)
 join '.cache/ine/tram.parquet' t on v.ine_mun=t.ine_mun and v.cvia=t.cvia and t.cpos=c.cod_postal
 union all select 'cdau_street',count(distinct target) from cases c join '.cache/cdau/*.parquet' a
 on c.ine_mun=a.ine_mun and norm(c.nombre_via)=norm(a.nom_via)""").fetchall():
    stats[key] = count
print(json.dumps(stats, indent=2))
