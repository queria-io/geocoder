"""List distinct unlocated sites. Do not treat the invalid positions as truth."""

import os
from pathlib import Path
import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "4GB"})
db.read_parquet(
    [str(Path(os.environ["BE_DATA"]) / (r + ".parquet")) for r in ["bru", "wal", "vlg"]]
).create_view("raw")
db.execute("""copy (
 select region_code,municipality_id,street_id,postcode,house_number,
 min(coalesce(streetname_de,streetname_fr,streetname_nl))||' '||house_number||', '||postcode||' '||
 min(coalesce(municipality_name_de,municipality_name_fr,municipality_name_nl)) as address
 from raw where status='current' group by 1,2,3,4,5
 having count(*) filter(latitude between 49 and 52 and longitude between 2 and 7)=0
 order by 1,2,3,4,5
) to '.cache/unlocated.json' (format json,array true)""")
