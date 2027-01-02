import json, sys, re
from addok.config import config
from contextlib import redirect_stdout

with redirect_stdout(sys.stderr):
    config.load()
from addok.core import search

rows = json.load(open(sys.argv[1]))
for row in rows:
    query = row["address"]
    if "--number-first" in sys.argv:
        # Addok defaults to recognizing leading digits only.
        query = re.sub(r"^([^,]+?) +(\d+)(?=,| +[1-9]\d{3} )", r"\2 \1", query)
    results = []
    for item in search(query, limit=10, autocomplete=False):
        house = bool(item.housenumber)
        results.append(
            dict(
                latitude=float(item.lat),
                longitude=float(item.lon),
                codes=dict(municipality_id=item.citycode, region_code=item.region_code),
                match_level="house_number" if house else "street",
                coordinates_level="address_point" if house else "street",
            )
        )
    print(json.dumps(results))
