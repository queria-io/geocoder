"""Enumerate source keys and expected multiplicity for the offline layout check."""
import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "4GB"})
db.execute("""copy (
  select k, count(*) n from '.cache/ryhti-direct/entries.parquet'
  group by k order by k
) to '.cache/layout-keys.jsonl' (format json)""")
