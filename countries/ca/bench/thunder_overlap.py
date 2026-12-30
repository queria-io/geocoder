"""Check aggregate coordinate coincidence on development buildings only."""
import json
from pathlib import Path
import sys

import duckdb


def audit(stage):
    db = duckdb.connect(config={"memory_limit": "1GB", "threads": 2})
    db.execute("""
        create table refs as select round(lat,6) y, round(lng,6) x
        from read_json_auto('.cache/tb-dev.jsonl',format='newline_delimited')
    """)
    result = {"dev": db.sql("select count(*) from refs").fetchall()[0][0]}
    for name, layer, lat, lng in (
        ("oda", "oda", "latitude", "longitude"),
        ("nar", "nar", "bg_latitude", "bg_longitude"),
        ("blockface", "nar", "bf_reppoint_latitude", "bf_reppoint_longitude"),
    ):
        db.read_parquet(str(stage / layer / "ON.parquet")).create_view("src", replace=True)
        result[name] = db.sql(f"""
            select count(*) from refs semi join (
                select round({lat},6) y, round({lng},6) x from src
                where {lat} between 47 and 49 and {lng} between -90 and -88
            ) using(y,x)
        """).fetchall()[0][0]
    return result


if __name__ == "__main__":
    print(json.dumps(audit(Path(sys.argv[1])), indent=2))
