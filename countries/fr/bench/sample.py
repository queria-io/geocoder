"""Keep parcel and in-index diagnostics separate."""

import csv
import json
import random
from collections import defaultdict
import duckdb
from pathlib import Path

rng = random.Random(20261229)
groups = defaultdict(list)
for r in json.load(open(".cache/dev.json")):
    groups[r["dep"]].append(r)
population = {
    r["department"]: float(r["population"])
    for r in csv.DictReader(open(".cache/coverage.csv"))
    if r["population"] and r["department"] in groups
}
weighted = []
for _ in range(2500):
    code = rng.choices(list(population), weights=list(population.values()))[0]
    weighted.append(groups[code].pop())
    if not groups[code]:
        del population[code]
json.dump(weighted, open(".cache/weighted.json", "w"))
db = duckdb.connect(config={"memory_limit": "4GB", "threads": 2})
data = []
for p in sorted(Path(".cache/points").glob("*.parquet")):
    data.extend(
        json.loads(
            db.execute(f"""
    select to_json(list(x order by x.seed)) from (
    select department as dep,code_insee as city,'BAN variant' as kind,
    lower(strip_accents(concat_ws(' ',numero,rep,nom_voie,code_postal,nom_commune))) as address,
    latitude as lat,longitude as lon,md5('fr1/'||source_row::varchar) as seed
    from read_parquet('{p}') where nom_voie is not null and code_postal is not null
    order by seed limit 10) x""").fetchone()[0]
            or "[]"
        )
    )
json.dump(data, open(".cache/variant.json", "w"))
