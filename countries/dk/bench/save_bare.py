"""Use the external building regression set to test removal of all locality text."""

import hashlib
import json
from pathlib import Path

panel = json.loads(Path(".cache/save-check.json").read_text())
for r in panel:
    r["address"] = r["street"] + " " + r["house_number"]
raw = json.dumps(panel, ensure_ascii=False).encode()
Path(".cache/save-bare.json").write_bytes(raw)
print(len(panel), hashlib.sha256(raw).hexdigest())
