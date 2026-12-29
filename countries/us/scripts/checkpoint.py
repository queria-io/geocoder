from download import root
from storage import connect, save
import sys

try:
    client = connect()
    if client:
        for name in (
            "coverage.csv",
            "unassigned.csv",
            "la.parquet",
            "los_angeles.csv.json",
        ):
            save(client, root / name, "inputs/r24/" + name)
except Exception as exc:
    sys.exit(type(exc).__name__)
