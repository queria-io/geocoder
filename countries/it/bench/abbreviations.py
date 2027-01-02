"""Vary only the initial locality type and preserve the rest of the civic input."""
import json
from pathlib import Path
import re

cache = Path(".cache")
rows = []
for row in json.loads((cache/"romagna.json").read_bytes()):
    query, n = re.subn(r"^localit[aà]['’]?\s+", "Loc. ",row["address"],flags=re.I)
    if n:
        row.update(address=query,kind="abbreviated_locality")
        rows.append(row)
if not rows:
    raise ValueError("No locality controls")
print(len(rows))
(cache/"abbr.json").write_text(json.dumps(rows))
