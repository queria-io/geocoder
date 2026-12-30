import sys, duckdb
from pathlib import Path

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.execute("set variable points = ?", [sys.argv[1]])
db.execute(Path("models/places.sql").read_text())
