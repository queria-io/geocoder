"""Regional round trips from one official building point per location."""
from pathlib import Path
import sys

import duckdb
from prepare import sha, write

db = duckdb.connect(config={"threads": 2, "memory_limit": "2GB"})
records = {}
for path in sorted((Path(sys.argv[1]) / "nar").glob("*.parquet")):
    db.read_parquet(str(path)).create_view("civic", replace=True)
    db.execute("create or replace view locations as " + Path("models/nar.sql").read_text())
    rows = db.sql("""select id,street_no,street,csdname,city,postal_code,latitude,longitude
        from locations
        where regexp_full_match(street_no, '[1-9][0-9]*')
          and csdname is not null and city is not null and postal_code is not null
        order by md5('ca2|' || id), id limit 300""").fetchall()
    region = path.stem
    for oid, no, street, town, mail, code, lat, lng in rows:
        for kind, suffix in (("civic", f"{town}, {region}"),
                             ("mail", f"{mail}, {region} {code}")):
            records[sha(region + oid + kind)] = dict(
                id=oid, address=f"{no} {street}, {suffix}", city=town,
                region=region, lat=lat, lng=lng, source="NAR", kind=kind)
    print(region, len(rows))
write(Path(".cache"), "register", records)
