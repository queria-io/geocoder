"""Find competing registered spellings without building a runtime index."""

from pathlib import Path

import duckdb

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
db.execute(Path("models/entries.sql").read_text().split(";")[0])
db.execute(r"""
create macro lit(s) as regexp_replace(lower(nfc_normalize(s)),'[^\p{L}0-9]','','g');
create table competing as
select distinct k from (
 select k,lit(v->>0) word from '.cache/entries.parquet' where starts_with(k,'h/')
 group by k,word having count(distinct lower(nfc_normalize(v->>0)))>1
);
""")
print("national keys", db.sql("select count(*) from competing").fetchall())
for panel in [
    "geofa-dev",
    "save-dev-bare",
    "dk2-train",
    "lists-dev",
    "geofa-test",
    "save-bare",
    "dk2-test",
    "lists-test",
]:
    db.execute(f"""
    copy (select a.* from '.cache/{panel}.json' a join competing
    on k='h/'||fold(street)||'/'||lower(house_number)
    where pattern!='standard')
    to '.cache/spelling-{panel}.json' (format json,array);
    """)
    print(
        panel, db.sql(f"select count(*) from '.cache/spelling-{panel}.json'").fetchall()
    )

# A separate, unqualified comparator panel on the same selected rows.
db.execute("""
copy (select * replace (street||' '||house_number as address)
from '.cache/spelling-geofa-test.json')
to '.cache/competing.json' (format json,array);
""")
db.execute(
    "copy (select k from competing order by k) to '.cache/spelling-keys.json' (format json,array)"
)
