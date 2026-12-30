"""Select a fixed local comparator subset in draw order. Keep rows private."""

import json
from collections import Counter
from hashlib import sha256
from pathlib import Path

rows = json.loads(Path(".cache/units-test.json").read_text())
seen = Counter()
chosen = []
for row in rows:
    if row["pattern"] == "invalid":
        continue
    key = row["local_government_code"], row["pattern"]
    seen[key] += 1
    if seen[key] <= 5:
        chosen.append(row)
assert len(seen) == 196 and len(chosen) == 980
data = json.dumps(chosen, ensure_ascii=False).encode()
Path(".cache/units-paired.json").write_bytes(data)
print(len(chosen), sha256(data).hexdigest())
