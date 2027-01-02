"""Stop before indexing if a reviewed Florida input is incomplete."""

import duckdb

with duckdb.connect(config={"threads": 2, "memory_limit": "2GB"}) as db:
    points = db.execute("""
        select count(*) filter (where starts_with(id, 'FLDOR:')),
               count(*) filter (where not starts_with(id, 'FLDOR:')),
               count(*) filter (where id is null or provider is null
                  or lat is null or lng is null or house is null or street is null)
        from '.cache/points.parquet'
    """).fetchone()
    roads = db.execute("""
        select count(*), count(distinct geoid),
               count(*) filter (where id is null or line is null or json_array_length(line) < 2)
        from '.cache/roads.parquet'
    """).fetchone()
    if points != (1_575_188, 42_595, 0) or roads != (1_950_081, 67, 0):
        raise SystemExit(f"Review Florida inputs before indexing: {points=} {roads=}")
