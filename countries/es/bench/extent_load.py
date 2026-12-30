"""Generate synthetic misses for latency measurement only."""

import json
from pathlib import Path

root = Path(".cache")
inputs = []
for row in json.loads((root / "locality.json").read_text()):
    prefix, sep, tail = row["address"].partition(" " + row["mask_number"] + ", ")
    if sep:
        inputs.append({"address": "Calle ZZPruebaZZ 7, " + tail})
assert len(inputs) == 2137
(root / "extent-load.json").write_text(json.dumps(inputs))
