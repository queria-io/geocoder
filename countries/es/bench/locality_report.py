"""Track previous long-distance errors through the explicit-locality experiment."""

import json
from collections import Counter
from pathlib import Path

import duckdb
from score import distance

root = Path(".cache")


def load(name):
    return json.loads((root / (name + ".json")).read_text())


def outcome(ref, row):
    if row is None:
        return "no_distinct_label"
    if not row["results"]:
        return "unanswered"
    d = distance(ref, row["results"][0])
    return "within100" if d <= 100 else "within1000_only" if d <= 1000 else "over1000"


new = {r["id"]: r for r in load("locality-gaps-output")}
far = []
stats = Counter()
for ref, old in zip(load("gaps"), load("gaps-output"), strict=True):
    assert ref["id"] == old["id"]
    row = new.get(ref["id"])
    before, after = outcome(ref, old), outcome(ref, row)
    if row:
        stats[before + "__" + after] += 1
        for hit in row["results"]:
            assert hit["match_level"] != "number"
            assert hit["codes"]["id_pob"]
            assert ref["id"].split("/")[0] not in [
                hit["source"].get("id_porpk"),
                *hit["source"].get("extent_ids", []),
                *hit["source"].get("endpoint_ids", []),
            ]
    if before == "over1000":
        far.append(
            (ref["id"].split("/")[0], old["results"][0]["source"]["id_porpk"], after)
        )
db = duckdb.connect(config={"threads": 2, "memory_limit": "2GB"})
(ready,) = root.glob("*/READY")
db.execute("create table cases(target varchar, sample varchar, outcome varchar)")
db.executemany("insert into cases values (?,?,?)", far)
db.sql(f"""create temp table matched as select id_porpk,id_pob from '{ready.parent}/*/*.parquet'
where id_porpk in (select target from cases union select sample from cases)""")
conflicts = db.sql("""select outcome,count(*) from cases join matched a on target=a.id_porpk
join matched b on sample=b.id_porpk where a.id_pob<>b.id_pob group by outcome""").fetchall()
print(
    json.dumps(
        {"transition": stats, "previous_settlement_conflicts": dict(conflicts)},
        sort_keys=True,
        indent=2,
    )
)
