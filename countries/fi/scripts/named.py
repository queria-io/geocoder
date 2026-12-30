"""Add named Finnish buildings to the optional directory SDB projection."""
from pathlib import Path
import duckdb
from paavo import prepare_paavo

prepare_paavo()

db = duckdb.connect(config={"threads": 2, "memory_limit": "3GB"})
db.execute("""
create view delivery as select * from
read_parquet('.cache/ryhti-direct/addresses/*/*.parquet', hive_partitioning=false)
""")
counts = db.sql("""
select count(*),count(distinct address_key),countif(source='Syke Ryhti 2026-12-30')
from delivery
""").fetchall()[0]
if counts != (3884694,) * 3:
    raise ValueError("Expected the complete December Ryhti delivery")
db.execute(Path("models/normalize.sql").read_text())
db.execute(Path("models/named.sql").read_text())
print(db.sql("select count(*),count(distinct k) from names").fetchall()[0])
