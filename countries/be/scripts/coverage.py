"""Count current registration records and civic sites independently of units."""

import duckdb, os
from pathlib import Path

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
paths = [
    str(Path(os.environ["BE_DATA"]) / (r + ".parquet")) for r in ["bru", "wal", "vlg"]
]
db.read_parquet(paths).create_view("addresses")
db.execute("""copy (
select region_code,municipality_id,count(*) as records,
count(distinct (street_id,house_number,postcode)) as sites,
count(*) filter(latitude between 49 and 52 and longitude between 2 and 7) as located,
count(distinct (street_id,house_number,postcode)) filter(latitude between 49 and 52 and longitude between 2 and 7) as located_sites
from addresses where status='current' group by all order by 1,2
) to 'coverage.csv' (header)""")
