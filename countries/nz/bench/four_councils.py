"""Balanced external development panel for the J comparator window."""
from pathlib import Path
import json
from waimakariri import save

rows = json.loads(Path("sample-place.json").read_bytes())
selected = []
for area in ["Kaikoura", "Mackenzie", "Timaru", "Waimate"]:
    sample = [r for r in rows if r["area"] == area + " District"][:125]
    if len(sample) != 125 or not all(
        (169.5 <= r["lon"] < 171.6 and -45.2 < r["lat"] <= -43.4) or
        (173 <= r["lon"] < 174.4 and -43.1 < r["lat"] <= -41.8) for r in sample
    ):
        raise ValueError("Invalid regional selection")
    selected.extend(sample)
save("panel-four", selected)
