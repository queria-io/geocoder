"""Audit search hints against actual SDB input keys, without exposing locations."""
import json
import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "3GB"})
db.execute("create view entries as from '.cache/entries.parquet'")
# Recompute from the searchable keys, including every civic and CAP candidate.
db.execute("""
    create temp table expected as
    select substr(k,3,6) as code,
           bool_or(left(k,2) in ('a:', 's:')) as streets,
           bool_or(left(k,2) in ('a:', 's:') and starts_with(substr(k,10),'loc ')) as literal,
           bool_or(left(k,2) in ('a:', 's:') and starts_with(substr(k,10),'localita ')) as expanded,
           bool_or(left(k,2)='l:') as places,
           bool_or(left(k,2)='l:' and regexp_matches(substr(k,10),'[0-9]')) as numbered
    from entries where left(k,2) in ('a:', 's:', 'l:') group by 1
""")
db.execute("""
    create temp table actual as
    select left(k,2) as kind, json_extract_string(v,'$[1]') as code,
           json_extract(v,'$[13]')::struct(streets bool,literal bool,expanded bool,
                                           places bool,numbered bool) as hints
    from entries where left(k,2) in ('c:', 'z:')
""")
for field in ("streets", "literal", "expanded", "places", "numbered"):
    missing, extra = db.execute(f"""
        select count(*) filter (where e.{field} and not coalesce(a.hints.{field},false)),
               count(*) filter (where a.hints.{field} and not coalesce(e.{field},false))
        from actual a full join expected e using(code)
    """).fetchall()[0]
    if missing:
        raise ValueError(f"{field} would suppress a lookup on {missing} rows")
    print(field, "conservative positives", extra)

if db.execute("select count(*) from actual where hints is null").fetchall()[0][0]:
    raise ValueError("Missing coverage")
print(json.dumps(db.sql("""
    select kind, count(*) as keys_checked, count(distinct code) as municipalities,
           count(distinct code) filter (where hints.streets) as streets,
           count(distinct code) filter (where hints.literal and hints.expanded) as both,
           count(distinct code) filter (where hints.literal and not hints.expanded) as abbreviated_only,
           count(distinct code) filter (where not hints.literal and hints.expanded) as expanded_only,
           count(distinct code) filter (where hints.numbered) as numbered
    from actual group by kind order by kind
""").fetchall()))
