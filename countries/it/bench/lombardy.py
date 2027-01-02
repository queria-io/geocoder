"""Rebuild same-source controls without CAP. Keep duplicate doors in scope."""
import json
from pathlib import Path
import duckdb

db = duckdb.connect(config={"memory_limit": "1GB"})
rows = db.sql("""
    select street || ' ' || num || coalesce('/'||suffix,'') || ', ' || city || ' ' || province as address,
           p.id as input_id, split_part(p.id,':',1) as source, code,
           if(suffix is null,'simple','suffix') as kind,p.lat,p.lon
    from '.cache/lombardy.parquet' p join '.cache/cities.parquet' using(code)
    where p.lon is not null and p.lat is not null and num is not null and num not in ('0','-1') and street is not null
    order by input_id
""")
panels = {"lombardy": [], "valley": [], "additions": []}
for row in rows.fetchall():
    record = dict(zip(rows.columns,row))
    target = {"5nty-g6dv":"additions", "8vuy-6e5d":"additions", "kakt-jtas":"valley"}
    panels[target.get(record["source"],"lombardy")].append(record)
for name,panel in panels.items():
    Path(f".cache/{name}.json").write_text(json.dumps(panel,ensure_ascii=False))
