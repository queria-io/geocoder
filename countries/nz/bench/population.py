"""Population-weighted matching audit. Do not interpret it as truth."""

import sys, csv, duckdb, json, hashlib
from pathlib import Path

pop = {
    r["territorial_authority"]: int(r["population"])
    for r in csv.DictReader(open(sys.argv[2]))
    if r["population"]
}
quotas = {k: 1200 * n / sum(pop.values()) for k, n in pop.items()}
counts = {k: int(x) for k, x in quotas.items()}
for k in sorted(quotas, key=lambda k: counts[k] - quotas[k])[
    : 1200 - sum(counts.values())
]:
    counts[k] += 1
db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.execute("create table quota(area varchar,n integer)")
db.executemany("insert into quota values (?,?)", list(counts.items()))
rows = db.execute(
    """
select address_id,concat_ws(', ',full_address_number||' '||full_road_name,suburb_locality,town_city),
latitude,longitude,area,if(unit is null,'other','unit')
from read_parquet(?) join quota on area=territorial_authority
where address_lifecycle='Current'
qualify row_number() over(partition by area order by md5('pop20261230'||address_id::varchar))<=n
order by address_id""",
    [sys.argv[1]],
).fetchall()
assert len(rows) == 1200
data = json.dumps(
    [
        dict(id=i, address=t, lat=a, lon=b, area=g, kind=k, source="AIMS")
        for i, t, a, b, g, k in rows
    ]
).encode()
Path(sys.argv[3]).write_bytes(data)
print(len(rows), hashlib.sha256(data).hexdigest())
