"""Filter frozen responses to a stricter reference panel without another lookup."""
from pathlib import Path
import json
import sys

root = Path(".cache")
name, engine = sys.argv[1:]
new = iter(json.loads((root / (name + ".json")).read_bytes()))
old = json.loads((root / (engine + "-" + name + ".json")).read_bytes())
target = next(new, None)
rows = []
for row in old:
    if target is not None and {k:v for k,v in row.items() if k != "answers"} == target:
        rows.append(row)
        target = next(new, None)
if target is not None or not rows:
    raise ValueError("The new panel must be a nonempty ordered subset")
print(engine, name, len(old), "->", len(rows))
(root / ("strict-" + engine + "-" + name + ".json")).write_text(json.dumps(rows))
