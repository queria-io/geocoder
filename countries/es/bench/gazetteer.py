"""Evaluate settlement-only proposals before enabling a live fallback."""

import json
from collections import Counter
from pathlib import Path

import duckdb
from score import distance

root = Path(".cache")
db = duckdb.connect(config={"threads": 2, "memory_limit": "2GB"})
db.sql(Path("models/norm.sql").read_text())
db.sql(
    """create table labels as select k,norm(json_extract_string(v,'$[0]')) city,v from '.cache/ngmep/entries.parquet'"""
)
rows = db.sql("""select id, list(v) filter(v is not null)
from (select id, 'i:@'||regexp_extract(address,'([0-9]{5}) ',1)||':'||
norm(regexp_extract(address,'[0-9]+, (.*), [0-9]{5} ',1)) k,
norm(regexp_extract(address,'[0-9]{5} (.*)$',1)) city from '.cache/locality-gaps.json')
left join labels using(k,city) group by id""").fetchall()
options = dict(rows)


def load(s):
    return json.loads((root / f"locality-gaps{s}.json").read_text())


stats = Counter()
for a, b, c in zip(load(""), load("-m"), load("-plain"), strict=True):
    assert a["id"] == b["id"] == c["id"]
    flags = ["all"] + (
        [] if b["results"] else ["miss"] + (["lost"] if c["results"] else [])
    )
    candidates = options[a["id"]] or []
    for flag in flags:
        stats[flag] += 1
        if len(candidates) != 1:
            stats[flag + ("_ambiguous" if candidates else "_none")] += 1
            continue
        _, _, code, kind, y, x, origin, _ = json.loads(candidates[0])
        d = distance(a, {"latitude": y / 1e6, "longitude": x / 1e6})
        for scope in (flag, flag + "_" + kind):
            stats[scope + "_answered"] += 1
            stats[scope + "_wrong_mun"] += a["ine_mun"] != code[:5]
            stats[scope + "_100"] += d <= 100
            stats[scope + "_1000"] += d <= 1000
print(json.dumps(stats, indent=2, sort_keys=True))
