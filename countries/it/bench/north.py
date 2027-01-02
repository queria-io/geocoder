"""Exhaustive controls for a new municipality and a former municipality."""
import csv
import json
import sys
from pathlib import Path
import duckdb

cache = Path(".cache")
rows = []
with (cache / "ferrara.csv").open() as f:
    for r in csv.DictReader(f):
        n = r["NUMERO"].split(".")[0]
        suffix = r["ESPONENTE"]
        civic = n + ("/" + suffix if suffix else "")
        rows.append(dict(address=f"{r['VIA_NOME_U']} {civic}, Ferrara FE",
                         source="ferrara", code="038008", input_id=r["ID_CIV"].split(".")[0],
                         kind="suffix" if suffix else "simple", lat=float(r["Y"]), lon=float(r["X"])))

db = duckdb.connect(config={"memory_limit":"1GB"})
for identifier, street, n, suffix, x, y in db.execute("""
    select id,street,num,suffix,lon,lat from '.cache/points.parquet'
    where source='ascot' and code='030038' and num!='0' and street is not null order by id
""").fetchall():
    civic = n + ("/" + suffix if suffix else "")
    rows.append(dict(address=f"{street} {civic}, Fiumicello Villa Vicentina UD",
                     source="ascot", code="030190", input_id=identifier, kind="former",
                     lat=y, lon=x))
if "--verify" in sys.argv:
    observed = json.loads((cache / "it-north.json").read_bytes())
    for source in ("ascot", "ferrara"):
        found = total = 0
        for target, row in zip(rows, observed, strict=True):
            if target != {k:v for k,v in row.items() if k != "answers"}:
                raise ValueError("Control input changed")
            if source == target["source"]:
                total += 1
                found += int(len(row["answers"]) == 1 and
                             row["answers"][0]["match_level"] == "address" and
                             row["answers"][0]["source"]["id"] == target["input_id"])
        print(source, found, total)
else:
    (cache / "north.json").write_text(json.dumps(rows))
