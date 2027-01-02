"""Reserve new panels before matching. No reuse of previous evaluation addresses."""

import json, re, hashlib
from sample import root


def key(r):
    return re.sub(r"[^A-Z0-9]", "", r["address"].upper())


used = set()
ids = set()
for kind in ("facilities", "independent"):
    for path in root.glob(kind + "-*.json"):
        for row in json.loads(path.read_text()):
            used.add(key(row))
            ids.add(row["id"])
with (root / "fresh.jsonl").open("w") as f:
    for line in (root / "facilities.jsonl").open():
        row = json.loads(line)
        if row["id"] in ids or key(row) in used:
            continue
        ids.add(row["id"])
        used.add(key(row))
        f.write(line)
print(hashlib.sha256((root / "fresh.jsonl").read_bytes()).hexdigest())
