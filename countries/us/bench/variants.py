"""Draw primary addresses deterministically. Keep every generated input private."""

import json, sys

sys.path.insert(0, "scripts")
import duckdb
from download import root
from truth import split


def variants(st):
    db = duckdb.connect(config={"memory_limit": "1GB", "threads": 1})
    query = """select id,house,street,coalesce(postal,city),zip,lat,lng from read_parquet(?)
       where regexp_full_match(zip,'[0-9]{5}') and coalesce(postal,city) is not null
         and coalesce(upper(lifecycle),'') not in ('INACTIVE','RETIRED','DELETED')
       order by md5(id) limit 2000"""
    names = {
        "STREET": "ST",
        "ROAD": "RD",
        "DRIVE": "DR",
        "AVENUE": "AVE",
        "LANE": "LN",
        "BOULEVARD": "BLVD",
    }
    for id, house, street, city, zipcode, lat, lng in db.execute(
        query, [str(root / "points" / ("st=" + st) / "*.parquet")]
    ).fetchall():
        pattern = ["abbreviate", "unit", "missing_zip", "missing_city"][int(id) % 4]
        line = house + " " + street
        if pattern == "unit":
            line += " Apt 2"
        if pattern == "abbreviate":
            line = " ".join(names.get(x, x) for x in line.upper().split()).lower()
        address = ", ".join(
            [line] + ([] if pattern == "missing_city" else [city]) + [st]
        )
        if pattern != "missing_zip":
            address += " " + zipcode
        yield dict(
            id=id,
            split=split(id),
            address=address,
            state=st,
            pattern=pattern,
            lat=lat,
            lng=lng,
        )


if __name__ == "__main__":
    with (root / "variants.jsonl").open("w") as dest:
        for st in sys.argv[1:]:
            for row in variants(st):
                dest.write(json.dumps(row) + "\n")
