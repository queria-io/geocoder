"""Measure exact bare-key collisions without inspecting any holdout labels."""

import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
db.execute("""
create table entrances as select k, (v->>5) municipality, (v->>9)::int registrations,
 json_array_length(v, '$[10]') units from '.cache/entries.parquet' where starts_with(k,'h/')
""")
print(
    db.sql("""
with collisions as (
select k,count(*) sites,count(distinct municipality) municipalities,sum(registrations) rows_total,
max(registrations) best,sum(coalesce(units,0)) unit_count from entrances group by k)
select count(*) keys_total,sum(sites) sites_total,sum(rows_total) rows_total,
sum(unit_count) unit_records, count(*) filter(sites>1) repeated_keys,
sum(sites) filter(sites>1) ambiguous_sites,
sum(sites) filter(municipalities>1) cross_municipality_sites,
sum(best) best_registered_rows,max(sites) maximum_candidates
from collisions
""").fetchall()
)
