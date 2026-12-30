"""Select potentially affected house keys. No evaluation data is used to build the index."""

from pathlib import Path

import duckdb

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
db.execute(Path("models/entries.sql").read_text().split(";")[0])
db.execute("""
create table mixed as
select k from '.cache/entries.parquet' where starts_with(k,'h/')
group by k having count(distinct (coalesce(json_array_length(v,'$[10]'),0)>0))=2
""")
for panel in ["geofa-dev", "geofa-test", "save-dev-bare", "save-bare"]:
    db.execute(f"""
    copy (select a.* from '.cache/{panel}.json' a join mixed
    on k='h/'||fold(street)||'/'||lower(house_number)
    where pattern in ('detached','terraced','farmhouse','row','multifamily'))
    to '.cache/housing-{panel}.json' (format json,array);
    """)
    print(
        panel, db.sql(f"select count(*) from '.cache/housing-{panel}.json'").fetchall()
    )
