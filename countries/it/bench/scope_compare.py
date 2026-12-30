"""Compare complete ordered candidates with frozen runs and emit aggregates only."""
import json
from pathlib import Path
import sys

from compare import compare

cache = Path(".cache")
baseline = Path(sys.argv[1])
summary = {}
for name in sys.argv[2:]:
    filename = f"it-{name}.json"
    before, after = [json.loads((folder / filename).read_bytes()) for folder in (baseline, cache)]
    summary[name] = compare(before, after)
    summary[name]["changed_lists"] = sum(
        a["answers"] != b["answers"] for a, b in zip(before, after, strict=True)
    )
print(json.dumps(summary, indent=2))
if not summary or any(panel["changed_lists"] for panel in summary.values()):
    raise SystemExit("Missing panel or changed candidate lists")
