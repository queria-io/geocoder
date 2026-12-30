import os
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 4, "memory_limit": "5GB"})
sql = Path("models/entries.sql").read_text()
for statement in db.extract_statements(sql):
    if statement.named_parameters:
        db.execute(
            statement,
            {"pilot": os.getenv("PILOT") == "1", "omit": os.getenv("OMIT", "")},
        )
    else:
        db.execute(statement)
print("sites", db.sql("select count(*) from sites").fetchall()[0][0])
