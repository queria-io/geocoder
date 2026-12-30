"""Inspect a locally approved INSPIRE BBR GeoPackage. No row-level export."""

import argparse
import hashlib
import json
import math
import sqlite3
import struct
from collections import Counter
from pathlib import Path


def point_status(blob, srid):
    """Check a GeoPackage standard geometry header and a 2D/3D ISO point."""
    if blob is None:
        return "missing"
    if not isinstance(blob, bytes) or len(blob) < 8 or blob[:3] != b"GP\x00":
        return "malformed"
    flags = blob[3]
    envelope = (flags >> 1) & 7
    if flags & 0xE0 or envelope > 4:
        return "unsupported"
    if struct.unpack_from(("<" if flags & 1 else ">") + "i", blob, 4)[0] != srid:
        return "crs_mismatch"
    if flags & 16:
        return "empty"
    offset = 8 + (0, 32, 48, 48, 64)[envelope]
    if len(blob) < offset + 5 or blob[offset] not in (0, 1):
        return "malformed"
    order = "<" if blob[offset] else ">"
    kind = struct.unpack_from(order + "I", blob, offset + 1)[0]
    width = {1: 2, 1001: 3, 2001: 3, 3001: 4}.get(kind)
    if not width:
        return "unsupported"
    if len(blob) != offset + 5 + 8 * width:
        return "malformed"
    x, y = struct.unpack_from(order + "dd", blob, offset + 5)
    if not math.isfinite(x) or not math.isfinite(y) or (x == 0 and y == 0):
        return "invalid_xy"
    return "finite_point"


# Interpret only the documented code shapes. Never emit arbitrary row values.
PLACEMENT_FIELDS = {
    "byg133KildeTilKoordinatsæt": ("E", "K", "L", "M"),
    "byg134KvalitetAfKoordinatsæt": ("1", "2", "3"),
    "byg135SupplerendeOplysningOmKoordinatsæt": ("11", "12", "21", "22", "31", "32"),
}


def placement(db, columns, srid):
    fields = []
    for name in PLACEMENT_FIELDS:
        matches = [k for k in (name, name.replace("æ", "ae")) if k in columns]
        if len(matches) > 1:
            raise ValueError("Conflicting placement columns")
        fields.append(matches[0] if matches else None)
    projection = ", ".join('"' + k + '"' if k else "NULL" for k in fields)
    geometry = Counter()
    combinations = Counter()
    for blob, *values in db.execute(f"select geometry, {projection} from building"):
        state = point_status(blob, srid)
        geometry[state] += 1
        if state != "finite_point":
            continue
        group = []
        for value, options in zip(values, PLACEMENT_FIELDS.values(), strict=True):
            code = str(value).strip() if value is not None else ""
            group.append(code if code in options else "unknown" if code else "missing")
        combinations["/".join(group)] += 1
    return {
        "geometry": dict(geometry),
        "source_quality_location_fields": fields,
        "finite_point_groups": dict(sorted(combinations.items())),
        "survey_review_count": combinations["L/1/11"],
    }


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
        coordinates = placement(db, columns, crs[0])
    return {
        "placement": coordinates,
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
