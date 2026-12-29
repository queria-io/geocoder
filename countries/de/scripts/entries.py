import os

from project import Path, db, sources

states = {
    "area": [],
    "pilot": ["BE"],
    "cities": ["NW", "HE"],
    "west": ["BE", "BB", "BW", "NW", "HE", "RP"],
    "full": [key for key in sources if key != "DE"],
}[os.getenv("PANEL", "full")]
files = [f".cache/{state}.parquet" for state in (states or ["BE"])]
db.read_parquet(files).create_view("address_points")
db.execute("create table enabled(state varchar)")
for state in states:
    db.execute("insert into enabled values (?)", [state])
db.execute(Path("models/entries.sql").read_text())
print(
    db.sql(
        "select left(k,2),count(*),max(length(v)) from '.cache/entries.parquet' group by 1"
    ).fetchall()
)
