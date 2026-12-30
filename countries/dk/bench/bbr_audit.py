"""Inspect a locally approved INSPIRE BBR GeoPackage. No row-level export."""

import argparse
import hashlib
import json
import sqlite3
from pathlib import Path


def audit(path: Path, expected: str):
    with path.open("rb") as stream:
        actual = hashlib.file_digest(stream, "sha256").hexdigest()
    if expected != actual:
        raise ValueError("Unexpected BBR snapshot")
    with sqlite3.connect(
        path.resolve().as_uri() + "?mode=ro&immutable=1", uri=True
    ) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA query_only=ON")
        db.execute("PRAGMA cache_size=-32768")
        if not db.execute(
            "select 1 from sqlite_master where type='table' and name='building'"
        ).fetchone():
            raise ValueError("Expected a building table")
        columns = [field[1] for field in db.execute("pragma table_info(building)")]
        crs = db.execute("""select srs_id, geometry_type_name from gpkg_geometry_columns
          where table_name='building' and column_name='geometry'""").fetchone()
        if not crs or crs[1].upper() != "POINT":
            raise ValueError("Expected a registered point geometry")
        counts = db.execute("""select count(*),
         count(nullif(trim(addressRepresentation),'')),
         count(nullif(trim(currentUse),'')),
         count(nullif(trim(inspireId_localId),'')),
         count(case when substr(geometry,1,2)=x'4750' then 1 end)
         from building""").fetchone()
    return {
        "sha256": actual,
        "crs_id": crs[0],
        "columns": columns,
        "counts": dict(
            zip(["rows", "address", "use", "local_id", "geometry_header"], counts)
        ),
        "eligible_independent": 0,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("sha256")
    args = parser.parse_args()
    print(json.dumps(audit(args.file, args.sha256)))
