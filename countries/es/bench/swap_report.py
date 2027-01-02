"""Count answers by level against the original, deliberately corrupted label."""

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

from score import distance

root = Path(".cache")
out = defaultdict(Counter)
for a, b in zip(
    json.loads((root / "swaps.json").read_text()),
    json.loads(Path(sys.argv[1]).read_text()),
    strict=True,
):
    assert a["id"] == b["id"]
    group = out[a["form"]]
    group["inputs"] += 1
    if not b["results"]:
        group["unanswered"] += 1
        continue
    hit = b["results"][0]
    level = hit["match_level"]
    group[level] += 1
    group[level + "_different_settlement"] += (
        hit["codes"].get("id_pob") != a["expected_place"]
    )
    group[level + "_over1000"] += distance(a, hit) > 1000
    group[level + "_within100"] += distance(a, hit) <= 100
print(json.dumps(out, indent=2, sort_keys=True))
