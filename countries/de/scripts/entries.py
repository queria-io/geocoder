import os

from project import Path, db, sources

states = {
    "munich": ["BY"],
    "supplement": ["HH", "BY"],
    "area": [],
    "pilot": ["BE"],
    "nw-he": ["NW", "HE"],
    "west": ["BE", "BB", "BW", "NW", "HE", "RP"],
    "full": [key for key in sources if key != "DE"],
}[os.getenv("PANEL", "full")]
files = [f".cache/{state}.parquet" for state in (states or ["BE"])]
if "HH" in states:
    from neighborhoods import aliases

    aliases(db)
    files[states.index("HH")] = ".cache/HH-search.parquet"
if os.getenv("PANEL") == "munich" or os.getenv("WITH_MUNICH") == "1":
    if "BY" not in states:
        raise ValueError("Munich requires the BY panel")
    files.append(".cache/munich.parquet")
db.read_parquet(files, union_by_name=".cache/munich.parquet" in files).create_view(
    "address_points"
)
if os.getenv("PANEL") == "munich" and os.getenv("SINGLE_ONLY") == "1":
    db.execute(
        "create temp table controls as select * from address_points where not contains(oid, ':multi:')"
    )
    db.table("controls").create_view("address_points", replace=True)
db.execute("create table enabled(state varchar)")
for state in states:
    db.execute("insert into enabled values (?)", [state])
db.execute(Path("models/estimates.sql").read_text())
print(
    "HH estimates",
    db.sql("select kind,count(*) from estimated group by kind").fetchall(),
)
entries = ".cache/entries.parquet"
if os.getenv("PANEL") == "munich":
    entries = ".cache/munich-entries.parquet"
db.execute(
    Path("models/entries.sql").read_text().replace(".cache/entries.parquet", entries)
)
print(
    db.sql(
        f"select left(k,2),count(*),max(length(v)) from '{entries}' group by 1"
    ).fetchall()
)
