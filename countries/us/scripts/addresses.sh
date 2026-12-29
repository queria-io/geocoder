#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -f .cache/complete ]]; then
  python scripts/prepare.py
  exit 0
fi
python scripts/inputs.py
python - <<'PYTHON'
from pathlib import Path
import hashlib

with Path(".cache/TXT.zip").open("rb") as stream:
    if hashlib.file_digest(stream, "sha256").hexdigest() != "efac5c350b4fefc9412b601e54f4a26e740049b251a6f9136ea5cc0f86a4ca83":
        raise ValueError("Review the new NAD archive before replacing r24")
PYTHON
python scripts/prepare.py
if [[ ! -f .cache/complete ]]; then
 python scripts/nad.py --stream | python scripts/nad.py
 python scripts/coverage.py
 python scripts/los_angeles.py
 python scripts/prepare.py --partition
 python scripts/checkpoint.py
 touch .cache/complete
 python -c 'from pathlib import Path; Path(".cache/TXT.zip").unlink(missing_ok=True)'
fi
