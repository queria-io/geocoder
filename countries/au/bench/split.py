"""Split complete connected components without printing any inputs."""
import hashlib
import json
from pathlib import Path
import sys

def sha(b):
    return hashlib.sha256(b).hexdigest()

def split(data, seed):
    parent = {}
    def root(x):
        while x != parent.setdefault(x, x):
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    keys = []
    for row in data:
        ids = []
        for field in ("building", "parcel", "canonical_site"):
            value = row[field]
            if not isinstance(value, str) or not value.strip():
                raise ValueError("Supply reviewed, namespaced site identifiers")
            ids.append(field + "/" + value.strip())
        keys.append(ids[0])
        for item in ids[1:]:
            a, b = root(ids[0]), root(item)
            parent[max(a,b)] = min(a,b)
    groups = {"dev": [], "confirmation": []}
    for row, key in zip(data, keys, strict=True):
        bucket = int(sha((seed + "/" + root(key)).encode()), 16) % 5
        groups["dev" if bucket else "confirmation"].append(row)
    if not all(groups.values()):
        raise ValueError("Insufficient groups")
    return groups

if __name__ == "__main__":
    raw = Path(sys.argv[1]).read_bytes()
    folder = Path(sys.argv[2])
    seed = "au-1"
    groups = split(json.loads(raw), seed)
    folder.mkdir(mode=0o700)
    report = {"input": sha(raw), "seed": seed}
    for label, records in groups.items():
        blob = json.dumps(records, sort_keys=True).encode()
        (folder / (label + ".json")).write_bytes(blob)
        report[label] = {"rows": len(records), "sha256": sha(blob)}
    (folder / "manifest.json").write_text(json.dumps(report, indent=2))
