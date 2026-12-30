"""Use the same national civic sites and multilingual catalog in a separate control."""

import duckdb, json

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 2})
db.execute("""select s.v,p.v from '.cache/entries.parquet' s
 join '.cache/entries.parquet' p on p.k='p'||s.k[2:]
 where starts_with(s.k,'s') order by s.k""")
while batch := db.fetchmany(256):
    for meta, data in batch:
        street = json.loads(meta)[0]
        pts = json.loads(data)

        def names(fields):
            return list(dict.fromkeys(street[k] for k in fields.split() if street[k]))

        houses = {p["h"]: dict(lat=p["y"] / 1e5, lon=p["x"] / 1e5) for p in pts}
        print(
            json.dumps(
                dict(
                    type="street",
                    name=names("sf sn sd"),
                    city=names("cf cn cd pf pn"),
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
