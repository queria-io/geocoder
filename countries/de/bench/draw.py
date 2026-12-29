"""Fix a smaller paired panel without relying on WFS ordering."""

import hashlib
import json
import sys
from pathlib import Path

for panel in sys.argv[1:]:
    rows = json.loads(Path(".cache", panel + ".json").read_text())
    rows.sort(key=lambda r: hashlib.sha256(("paired1:" + r["oid"]).encode()).digest())
    p = Path(".cache", panel + "-paired.json")
    p.write_text(json.dumps(rows[:1000], ensure_ascii=False))
    print(p, len(rows[:1000]), hashlib.sha256(p.read_bytes()).hexdigest())
