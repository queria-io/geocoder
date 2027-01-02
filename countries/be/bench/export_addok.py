"""Use the same national civic sites and multilingual catalog in a separate control."""

import duckdb, json, os, sys
from pathlib import Path

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 2})
include_postal = "--postal" in sys.argv
labels = {}
if include_postal:
    db.read_parquet(
        str(Path(os.environ["BE_DATA"]) / "postal-BE-*.parquet")
    ).create_view("postal")
    labels = dict(
        db.execute("""
    select region_code||':'||city_no||':'||street_no||':'||postal_id,
    case when region_code='BE-VLG' and contains(postal_nl,'/') then string_split(postal_nl,'/')
         when region_code='BE-WAL' then [citypart_fr,citypart_de]
         else [] end
    from postal where not without_addresses
    """).fetchall()
    )
db.execute("""select s.v,p.v from '.cache/entries.parquet' s
 join '.cache/entries.parquet' p on p.k='p'||s.k[2:]
 where starts_with(s.k,'s') order by s.k""")
while batch := db.fetchmany(256):
    for meta, data in batch:
        records = json.loads(meta)
        street = records[0]
        if not include_postal:
            records = records[:1]
        pts = json.loads(data)

        def names(fields, extra=()):
            values = [record[k] for record in records for k in fields.split()]
            return list(dict.fromkeys(value for value in [*values, *extra] if value))

        houses = {p["h"]: dict(lat=p["y"] / 1e5, lon=p["x"] / 1e5) for p in pts}
        print(
            json.dumps(
                dict(
                    type="street",
                    name=names("sf sn sd"),
                    city=names("cf cn cd pf pn", labels.get(street["id"], [])),
                    postcode=street["z"],
                    citycode=street["m"],
                    region_code=street["r"],
                    importance=1.0,
                    housenumbers=houses,
                    **houses[pts[len(pts) // 2]["h"]],
                ),
                ensure_ascii=False,
            )
        )
