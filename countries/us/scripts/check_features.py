"""Compare two independent projections of the same public source snapshot."""

import sys

import duckdb
import rural
from features import build


def check(code):
    with duckdb.connect(config={"memory_limit": "1GB"}) as db:
        legacy = list(map(tuple, rural.dwellings(code, [])))
        roofs = rural.footprint_dwellings(db, code, [])
        if roofs != legacy:
            raise ValueError("Dwelling projection changed")
        missed = db.execute(
            """
            with features as (select * from read_parquet(?)), sides as (
              select tlid || 'L' as id, fullname as street, lfromhn as a, ltohn as b, zipl as zip, parityl as parity from features
              union all
              select tlid || 'R', fullname, rfromhn, rtohn, zipr, parityr from features
            ), ranges as (
              select * from sides where street is not null
              and regexp_full_match(a,'[0-9]+') and regexp_full_match(b,'[0-9]+')
            ), legacy as (
              select id,street,a,b,zip,parity from read_parquet(?)
            )
            select count(*) from (
              (select * from ranges except all select * from legacy)
              union all (select * from legacy except all select * from ranges)
            )
        """,
            [str(build("streets", code)), f".cache/roads/{code}.parquet"],
        ).fetchone()[0]
        if missed:
            raise ValueError("Range projection differs")
        print(code, len(roofs), "dwellings, matching ranges")


if __name__ == "__main__":
    for code in sys.argv[1:]:
        check(code)
