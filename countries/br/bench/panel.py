"""Postal self-retrieval diagnostic only. Group all variants before splitting."""

import sys

sys.path.insert(0, "scripts")
from uf import UF
import hashlib
import json
import duckdb

rows = (
    duckdb.connect(config={"memory_limit": "512MB"})
    .execute("""
select postal_code, place_name, state_code, municipality_code, latitude, longitude
from '.cache/postal.parquet' order by postal_code""")
    .fetchall()
)
files = {s: open(f".cache/{s}.jsonl", "w") for s in ("dev", "check")}
for cep, place, state, code, lat, lng in rows:
    group = code or state + place
    split = (
        "check" if hashlib.sha256(("br1:" + group).encode()).digest()[0] < 51 else "dev"
    )
    for kind, address in [
        ("cep", cep[:5] + "-" + cep[5:]),
        ("compact", cep),
        ("no_cep", f"{place.upper()} / {UF[state]}"),
        ("place", place),
        ("combined", f"{place}, CEP {cep}"),
    ]:
        print(
            json.dumps(
                dict(
                    address=address,
                    kind=kind,
                    state=state,
                    code=code,
                    postal_code=cep,
                    latitude=lat,
                    longitude=lng,
                    source="geonames-postal",
                )
            ),
            file=files[split],
        )
for f in files.values():
    f.close()
    print(f.name, hashlib.sha256(open(f.name, "rb").read()).hexdigest())
