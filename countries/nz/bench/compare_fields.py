"""Pair two council input forms and count changes without printing records."""
from collections import Counter
import json
import sys
from aggregate import read, metres

area, place, first, second = map(read, sys.argv[1:])
counts = Counter()
for raw, rich, a, b in zip(area, place, first, second, strict=True):
    if any(raw[k] != rich[k] for k in ("id", "area", "lat", "lon")):
        raise ValueError("Unpaired plots")
    x, y = metres(raw, a), metres(rich, b)
    counts["n"] += 1
    if max(x, y) <= 100:
        counts["both100"] += 1
    elif y <= 100:
        counts["gained100"] += 1
    elif x <= 100:
        counts["lost100"] += 1
        counts["lost_to_missing"] += int(not b)
    else:
        counts["neither"] += 1
    if a and not b:
        counts["lost_ambiguous" if a[0].get("ambiguous") else "lost_single"] += 1
    if a and x > 1000:
        counts["far"] += 1
        counts["far_ambiguous"] += int(bool(a[0].get("ambiguous")))
        counts["far_to_hit"] += int(y <= 100)
        counts["far_to_missing"] += int(not b)
print(json.dumps(counts, indent=2))
