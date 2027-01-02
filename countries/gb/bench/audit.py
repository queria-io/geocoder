"""Export a narrow reference directly from source partitions for a full SDB readback."""
import json
import sys
from pathlib import Path

import duckdb

root = Path(sys.argv[1])
receipt = json.loads((root / "receipt.json").read_text())
if receipt["source"] != "Open Postcode Geo":
    raise ValueError("Expected Open Postcode Geo")
db = duckdb.connect(config={"threads": 1, "memory_limit": "1800MB"})
db.read_parquet(str(root / "*.parquet")).create_view("source")
db.execute("""
    copy (
        select replace(postcode,' ','') pc, country, latitude, longitude, quality, record
        from source where status='live' and quality between 1 and 3 order by pc
    ) to '.cache/audit.csv' (header false)
""")
