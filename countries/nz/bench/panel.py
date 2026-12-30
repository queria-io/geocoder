"""Small paired comparison panel for expensive local services."""

from pathlib import Path
import hashlib, json, sys

rows = json.loads(Path(sys.argv[1]).read_text())
sample = sorted(
    rows, key=lambda r: hashlib.sha256(f"nz20261230:{r['id']}".encode()).digest()
)[:200]
raw = json.dumps(sample).encode()
Path(sys.argv[2]).write_bytes(raw)
print(len(sample), hashlib.sha256(raw).hexdigest())
