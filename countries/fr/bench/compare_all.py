"""Score the same development queries against one disposable local index per department."""

import json
import os
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

root = Path(".cache")
groups = defaultdict(list)
for row in json.loads((root / "dev.json").read_text()):
    groups[row["dep"]].append(row)
answers = []
for dep, rows in groups.items():
    dest = root / f"addok-{dep}.json"
    if not dest.exists():
        with (root / "comparison.log").open("w") as log:
            subprocess.run(
                [sys.executable, "bench/compare.py", dep],
                env={**os.environ, "PANEL_SIZE": "500", "OUTPUT": str(dest)},
                check=True,
                stdout=log,
                stderr=log,
            )
    batch = json.loads(dest.read_text())
    assert [{k: v for k, v in x.items() if k != "answers"} for x in batch] == rows[:500]
    answers.extend(batch)
    print(dep, len(batch), flush=True)
(root / "reference.json").write_text(json.dumps(answers))
