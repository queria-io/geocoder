"""Stress the municipal panels by removing every locality hint."""

import hashlib
import json
from pathlib import Path

for name, out in [
    ("dev", "save-dev-bare"),
    ("check", "save-bare"),
    ("unlinked", "save-unlinked-bare"),
]:
    panel = json.loads(Path(f".cache/save-{name}.json").read_text())
    for r in panel:
        r["address"] = r["street"] + " " + r["house_number"]
    raw = json.dumps(panel, ensure_ascii=False).encode()
    Path(f".cache/{out}.json").write_bytes(raw)
    print(out, len(panel), hashlib.sha256(raw).hexdigest())
