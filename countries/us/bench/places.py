"""Score both providers against the same polygon vintage."""

from sample import assign
import sys, json

rows = json.load(sys.stdin)
assign(rows)
print(json.dumps([r["place"] for r in rows]))
