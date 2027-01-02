"""Construct same-register no-CAP controls, keeping alternate street orders separate."""
from collections import Counter, defaultdict
import json
from pathlib import Path
import sys

import duckdb

cache = Path(".cache")


def generate():
    db = duckdb.connect(config={"memory_limit":"2GB","threads":2})
    for name, town, column in [
        ("palermo","Palermo PA","street"), ("parma","Parma PR","street"),
        ("parma_order","Parma PR","nomevia"),
    ]:
        table = name.split("_")[0]
        where = "where lower(nomevia)<>lower(street)" if name=="parma_order" else ""
        db.execute(f"""
            copy (select {column}||' '||num||coalesce('/'||suffix,'')||', {town}' as address,
                         id as input_id, code, source, lat, lon,
                         if(suffix is null,'simple','suffix') as kind
                  from '.cache/{table}.parquet' {where} order by id)
            to '.cache/{name}.json' (format json, array true)
        """)


def verify(name):
    groups = defaultdict(Counter)
    for row in json.loads((cache/f"it-{name}.json").read_bytes()):
        for key in ("all",row["kind"]):
            stats = groups[key]
            stats["n"] += 1
            answers = row["answers"]
            stats["multiple"] += len(answers)>1
            for k in (1,3,5):
                stats[f"id_at_{k}"] += any(
                    a["match_level"]=="address" and a["codes"]["municipality"]==row["code"]
                    and a["source"]["id"]==row["input_id"] for a in answers[:k])
    return groups


if __name__ == "__main__":
    if len(sys.argv)>1:
        print(json.dumps({name:verify(name) for name in sys.argv[1:]},indent=2))
    else:
        generate()
