"""Deterministic paired subset for the regional comparator."""
import json
from pathlib import Path
from waimakariri import save

for name in ("sample", "repeated"):
    path = Path(name + "-place.json")
    if not path.exists():
        continue
    for suffix in ["area", "place"]:
        label = name + "-" + suffix
        rows = json.loads(Path(label + ".json").read_bytes())
        sample = rows[:500]
        if not all(169 <= r["lon"] < 173 and -45.6 < r["lat"] <= -42.5 for r in sample):
            raise ValueError("Comparison window excludes sample points")
        save("panel-" + label, sample)
if not Path("sample-place.json").exists():
    rows = json.loads(Path("raw-area.json").read_bytes())[:500]
    if not all(169 <= r["lon"] < 173 and -45.6 < r["lat"] <= -42.5 for r in rows):
        raise ValueError("Comparison window excludes sample points")
    save("panel-raw-area", rows)
