import os

from project import Path, db

states = {"area": [], "pilot": ["BE"], "full": ["BE", "BW", "BB"]}[
    os.getenv("PANEL", "full")
]
db.execute("create table enabled(state varchar)")
for state in states:
    db.execute("insert into enabled values (?)", [state])
db.execute(Path("models/entries.sql").read_text())
print(
    db.sql(
        "select left(k,2),count(*),max(length(v)) from '.cache/entries.parquet' group by 1"
    ).fetchall()
)
