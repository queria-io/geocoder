"""Generate private, index-derived probes. Never count these as independent truth."""

import duckdb, json, hashlib, os, sys
from pathlib import Path

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
panels = {"dev": [], "check": []}
for region in sys.argv[1:] or ["bru", "wal", "vlg"]:
    path = Path(os.environ["BE_DATA"]) / (region + ".parquet")
    db.read_parquet(str(path)).create_view("r", replace=True)
    for fold in panels:
        rows = db.execute(
            """
          with candidates as (
          select region_code as region, municipality_id as municipality, postcode, house_number as house,
          coalesce(streetname_de,streetname_fr,streetname_nl) as street,
          coalesce(municipality_name_de,municipality_name_fr,municipality_name_nl) as city,
          streetname_nl as alt,latitude,longitude,address_id,box_number,
          md5('be2026/'||region_code||municipality_id||street_id) as cluster
          from r where status='current' and latitude between 49 and 52 and longitude between 2 and 7
          and postcode is not null and street is not null and house_number is not null)
          select to_json(c) from candidates c where (left(cluster,1) in ('0','1','2','3'))=?
          qualify row_number() over(partition by cluster order by md5(address_id))=1
          order by cluster limit 500
        """,
            [fold == "check"],
        ).fetchall()
        for (raw,) in rows:
            r = json.loads(raw)
            base = r["street"] + " " + r["house"]
            place = r["postcode"] + " " + r["city"]
            variants = {
                "standard": base + ", " + place,
                "no_postcode": base + ", " + r["city"],
                "case": base.upper() + " " + place,
                "number_first": r["house"] + ", " + r["street"] + ", " + place,
            }
            if r["box_number"]:
                variants["unit"] = base + " bus " + r["box_number"] + ", " + place
            if r["alt"] and r["alt"] != r["street"]:
                variants["alias"] = r["alt"] + " " + r["house"] + ", " + place
            for kind, address in variants.items():
                panels[fold].append(dict(r, kind=kind, address=address, source="BeSt"))
for fold, rows in panels.items():
    content = json.dumps(rows, ensure_ascii=False).encode()
    Path(".cache/" + fold + ".json").write_bytes(content)
    print(fold, len(rows), hashlib.sha256(content).hexdigest())
