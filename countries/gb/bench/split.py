"""Split validated, de-identified records by connected components."""
import hashlib
import json
import sys
from pathlib import Path

seed = b"gb-v1"
src, dest = map(Path, sys.argv[1:])
rows = [json.loads(line) for line in src.read_bytes().splitlines()]
parent = {r["id"]: r["id"] for r in rows}
if not rows or len(parent) != len(rows):
    raise ValueError("Empty or repeated identifiers")


def root(x):
    while x != parent[x]:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x


seen = {}
for r in rows:
    if r.get("independenceReviewed") is not True:
        raise ValueError("Unreviewed reference")
    for field in ("building", "parcel", "canonicalAddress"):
        if not r.get(field):
            raise ValueError("Missing grouping evidence")
        a, b = root(r["id"]), root(seen.setdefault((field, r[field]), r["id"]))
        parent[max(a, b)] = min(a, b)
parts = {"dev": [], "confirm": []}
for r in sorted(rows, key=lambda r: r["id"]):
    value = hashlib.sha256(seed + root(r["id"]).encode()).digest()
    parts["confirm" if int.from_bytes(value) % 5 == 0 else "dev"].append(r)
if not all(parts.values()):
    raise ValueError("Insufficient groups for split")
dest.mkdir(mode=0o700, parents=True, exist_ok=False)
manifest = {"seed": seed.decode(), "input": hashlib.sha256(src.read_bytes()).hexdigest()}
for name, records in parts.items():
    data = "".join(json.dumps(r, sort_keys=True) + "\n" for r in records).encode()
    (dest / (name + ".jsonl")).write_bytes(data)
    manifest[name] = {"n": len(records), "sha256": hashlib.sha256(data).hexdigest()}
(dest / "manifest.json").write_text(json.dumps(manifest, indent=2))
