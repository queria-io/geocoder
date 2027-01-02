"""Screen for coordinate reuse. Zero exact matches cannot establish independence."""

import json
import sys
from pathlib import Path

import duckdb


def audit(stage, region="NS"):
    db = duckdb.connect(config={"threads": 2, "memory_limit": "1GB"})
    name = {"NS": "hrmDev", "QC": "rptDev", "MB": "wpgDev"}[region]
    db.read_json(f".cache/{name}.jsonl", format="newline_delimited").create_view(
        "sample"
    )
    output = {}
    for source, lat, lng in [
        ("oda", "latitude", "longitude"),
        ("nar", "bg_latitude", "bg_longitude"),
        ("nar", "bf_reppoint_latitude", "bf_reppoint_longitude"),
    ]:
        db.read_parquet(str(stage / source / f"{region}.parquet")).create_view(
            "points", replace=True
        )
        output[lat] = {
            digits: db.sql(f"""
                select count(*) from sample s semi join points p
                on round(s.lat, {digits})=round(p.{lat}, {digits})
                and round(s.lng, {digits})=round(p.{lng}, {digits})
            """).fetchall()[0][0]
            for digits in [5, 6]
        }
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    audit(Path(sys.argv[1]), *sys.argv[2:])
