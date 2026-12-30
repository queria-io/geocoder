"""Validate the national materialization without opening any held-out rows."""

import duckdb, json, hashlib
from pathlib import Path

db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
root = Path(".cache")
(ready,) = root.glob("*/READY")
receipt = {}
for name, glob in [
    ("source", f"{ready.parent}/*/*.parquet"),
    ("entries", ".cache/entries/*.parquet"),
    ("grid", ".cache/grid/*.parquet"),
]:
    db.sql(f"create or replace view part as from '{glob}'")
    if name == "source":
        n, portals = db.sql(
            "select count(*),count(*) filter(tipo='Portal') from part"
        ).fetchall()[0]
        if (n, portals) != (15662297, 15471330):
            raise ValueError("Source counts changed")
    elif name == "entries":
        # Count every point in each group, including kilometre posts.
        (n,) = db.sql(
            "select sum(json_array_length(v,'$[5]')) from part where starts_with(k,'s:')"
        ).fetchall()[0]
        if n != 15662297:
            raise ValueError("Forward rows omitted")
    else:
        (n,) = db.sql("select sum(json_array_length(v)) from part").fetchall()[0]
        if n != 15471330:
            raise ValueError("Reverse rows omitted")
    receipt[name] = n
    print(name, n, flush=True)
for table, expected in {"vias": 906194, "tram": 1527547, "sections": 36669}.items():
    stats = db.sql(
        f"select count(*),count(distinct row_id),count(distinct archive_sha256) from '.cache/ine/{table}.parquet'"
    ).fetchall()
    if stats != [(expected, expected, 1)]:
        raise ValueError("Review INE source keys")
    receipt["ine_" + table] = expected
n, keys = db.sql(
    "select count(*),count(distinct k) from '.cache/ine/entries.parquet'"
).fetchall()[0]
if (n, keys) != (1323317, 689309):
    raise ValueError("Review eligible section ranges")
receipt["ine_entries"] = n
for path in [root / "index/data", root / "index/reverse/data", root / "index/ine/data"]:
    manifest = json.loads((path / "manifest.json").read_text())
    receipt[str(path)] = {
        k: manifest[k] for k in ["sourceVersion", "revision", "bytes", "files"]
    }
    for data in sorted((path / manifest["revision"][:16]).rglob("*")):
        if data.is_file():
            with data.open("rb") as f:
                receipt[str(data)] = hashlib.file_digest(f, "sha256").hexdigest()
(root / "receipt.json").write_text(json.dumps(receipt, indent=2, sort_keys=True))
