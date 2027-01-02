"""Fail on mixed releases, omitted points, extra grid entries or incomplete SDB files."""

import csv
import json
from pathlib import Path

import duckdb

root = Path(".cache")


def verify():
    receipts = list(csv.DictReader((root / "sources.csv").open()))
    if not receipts or len({r["updated"] for r in receipts}) != 1:
        raise ValueError("Expected a single BAN export day")
    db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
    expected = {
        r["department"]: (int(r["points"]), r["sha256"])
        for r in receipts
        if r["parquet"]
    }
    rows = db.execute("""select department,count(*),min(source_sha256),max(source_sha256),
        min(source_row),max(source_row),count(distinct source_row),
        count(*) filter(where nom_voie is not null and code_postal is not null)
        from read_parquet('.cache/points/*.parquet') group by 1""").fetchall()
    if len(rows) != len(expected):
        raise ValueError("Missing export")
    for dep, n, lo, hi, start, end, unique, _ in rows:
        if expected[dep] != (n, lo) or hi != lo or (start, end, unique) != (1, n, n):
            raise ValueError(dep)
    eligible = sum(r[-1] for r in rows)
    for name, expr in [
        ("entries", "json_array_length(v,'$.pts')"),
        ("aux", "json_array_length(v)"),
        ("places", "1"),
    ]:
        key = "s/%" if name == "entries" else "g/%" if name == "aux" else "%"
        total = db.execute(
            f"select sum({expr}) from read_parquet('.cache/{name}.parquet') where k like '{key}'"
        ).fetchone()[0]
        if name == "places":
            for prefix in ("l/", "m/", "h/", "t/", "f/"):
                if not db.execute(
                    "select count(*) from '.cache/places.parquet' where starts_with(k,?) and json_valid(v)",
                    [prefix],
                ).fetchone()[0]:
                    raise ValueError("Missing locality source")
        elif total != eligible:
            raise ValueError(f"Unexpected {name} count")
        folder = root / "index" / ("data" if name == "entries" else name + "/data")
        manifest = json.loads((folder / "manifest.json").read_text())
        files = [p for p in folder.rglob("*") if p.is_file()]
        if (
            len(files) != manifest["files"]
            or sum(p.stat().st_size for p in files) != manifest["bytes"]
        ):
            raise ValueError("Unexpected SDB files")
        print(name, total, manifest["revision"], manifest["bytes"])


if __name__ == "__main__":
    verify()
