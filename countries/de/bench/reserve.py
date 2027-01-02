"""Draw new sites, excluding all municipalities in the first paired check."""

import hashlib
import json
from pathlib import Path

root = Path(".cache")


def load(name):
    return json.loads((root / (name + ".json")).read_text())


tested = load("sl-check-paired")
full = load("sl-check")
used = {r["municipality"] for r in tested}
remaining = [r for r in full if r["municipality"] not in used]
print(len(used), len(remaining))
path = root / "sl-reserve.json"
path.write_text(json.dumps(remaining, ensure_ascii=False))
print(hashlib.sha256(path.read_bytes()).hexdigest())
