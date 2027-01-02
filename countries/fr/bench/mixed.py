"""Fixed, geographically dispersed CPU profile from local development inputs."""

import hashlib
import json
import re
import sys
from pathlib import Path


def sample(path):
    return sorted(
        json.loads(Path(path).read_text()),
        key=lambda r: hashlib.sha256(("mixed-v1/" + r["address"]).encode()).digest(),
    )


mainland, overseas = map(sample, sys.argv[1:3])
cities = set()
deps = set()
groups = []
for group in ("high", "abbreviated", "other", "overseas"):
    rows = []
    for r in overseas if group == "overseas" else mainland:
        dep, city, a = r["dep"], r["city"], r["address"]
        if city in cities or dep == "42":
            continue
        if group != "overseas":
            if dep in deps or len(dep) != 2:
                continue
            kind = (
                "high"
                if int(a.split()[0]) >= 5000
                else "abbreviated"
                if re.search(r"\b(CHE|RTE|IMP|PL)\b", a)
                else "other"
            )
            if kind != group:
                continue
        rows.append({"address": a})
        deps.add(dep)
        cities.add(city)
        if len(rows) == 25:
            break
    if len(rows) != 25:
        raise ValueError(group)
    groups.append(rows)
data = json.dumps([r for batch in zip(*groups, strict=True) for r in batch]).encode()
Path(sys.argv[3]).write_bytes(data)
print(len(cities), sorted(deps), hashlib.sha256(data).hexdigest())
