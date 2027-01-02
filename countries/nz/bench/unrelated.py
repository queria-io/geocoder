"""Substitute real but unrelated registered locality labels within one authority."""
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
import json
import sys

import duckdb
from waimakariri import save, key

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.read_parquet(sys.argv[1]).create_view("points")
db.read_parquet(sys.argv[2]).create_view("places")
all_names = defaultdict(set)
related = defaultdict(set)
for name, additional, authorities in db.sql("select name,additional_name,territorial_authority from places").fetchall():
    for district in (authorities or "").split(","):
        area = district.strip()
        all_names[area].add(name)
        related[area, name].update(key(s) for s in (additional or "").split(","))
sample = json.loads(Path(sys.argv[3]).read_bytes())
ids = [r["id"] for r in sample]
sites = db.execute("""
select address_id, full_address_number, full_road_name, suburb_locality, town_city
from points where address_id in (select unnest(?))
""", [ids]).fetchall()
by_id = {i: (n, road, suburb, city) for i, n, road, suburb, city in sites}
out = []
for row in sample:
    area = row["area"]
    n, road, suburb, city = by_id[row["id"]]
    exclude = related[area, suburb] | {key(suburb), key(city or "")}
    pool = sorted(x for x in all_names[area] if key(x) and key(x) not in exclude)
    if pool:
        seed = sha256(f"nz-n-negative:{row['id']}".encode()).digest()
        other = pool[int.from_bytes(seed, "big") % len(pool)]
        out.append(dict(row, address=f"{n} {road}, {other}, {area}"))
save(Path(sys.argv[3]).stem + "-unrelated", out)
