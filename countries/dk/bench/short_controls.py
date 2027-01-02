"""Select every GeoFA row lacking an exact postal key, before any abbreviations."""

from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
db.execute(Path("models/entries.sql").read_text().split(";")[0])
db.execute("""
create table keys as select distinct fold(street) road, lower(house_number) num, postal_code zip
from '.cache/addresses.parquet';
""")
for panel in ["dev", "test"]:
    db.execute(f"""
    copy (select a.* from '.cache/geofa-{panel}.json' a anti join keys
    on fold(street)=road and lower(house_number)=num and postal_code=zip)
    to '.cache/short-{panel}.json' (format json, array);
    """)
