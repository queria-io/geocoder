"""Stop before indexing if a reviewed Florida input is incomplete."""

import argparse
import hashlib
from pathlib import Path

import duckdb

SITE_SHA256 = "a893e9c7bc355c1ce32ffd933eff8b10bd0af0235eb7cb01c8b069f2eb2c0d8d"


def add_sites(db, cache):
    site = cache / "sites-hillsborough.parquet"
    with site.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != SITE_SHA256:
            raise ValueError("Unexpected Hillsborough site release")
    points = cache / "points.parquet"
    roads = cache / "roads.parquet"
    if not db.execute(
        "select exists(from read_parquet(?) where geoid='12057')", [str(roads)]
    ).fetchone()[0]:
        raise ValueError("Missing Hillsborough roads")
    if db.execute(
        "select exists(from read_parquet(?) where parcel_county='12057')", [str(points)]
    ).fetchone()[0]:
        raise ValueError("Overlapping Hillsborough parcels")
    combined = cache / "combined.parquet"
    db.execute(
        """
        copy (select * exclude(parcel_county) from read_parquet(?)
              union all by name select * from read_parquet(?))
        to ? (format parquet)
    """,
        [str(points), str(site), str(combined)],
    )
    combined.replace(points)


def verify(db, with_hillsborough=False):

    points = db.execute("""
        select count(*) filter (where starts_with(id, 'FLDOR:')),
               count(*) filter (where not starts_with(id, 'FLDOR:')),
               count(*) filter (where id is null or provider is null
                  or lat is null or lng is null or house is null or street is null
                  or (starts_with(id,'FLDOR:') and not coalesce(regexp_full_match(parcel_county,'12[0-9]{3}'),false))),
               count(distinct parcel_county)
        from '.cache/points.parquet'
    """).fetchone()
    roads = db.execute("""
        select count(*), count(distinct geoid),
               count(*) filter (where id is null or line is null or json_array_length(line) < 2)
        from '.cache/roads.parquet'
    """).fetchone()
    if points != (1_575_188, 42_595, 0, 14) or roads != (1_950_081, 67, 0):
        raise SystemExit(f"Review Florida inputs before indexing: {points=} {roads=}")

    if with_hillsborough:
        add_sites(db, Path(".cache"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--with-hillsborough", action="store_true")
    with duckdb.connect(config={"threads": 2, "memory_limit": "2GB"}) as db:
        verify(db, parser.parse_args().with_hillsborough)
