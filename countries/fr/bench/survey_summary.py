"""Exploratory sensitivity only. Keep separate geography scores as the primary results."""

import json
import subprocess
import sys
from pathlib import Path

root = Path(".cache/panel")
out = Path(sys.argv[1])
for key in ["all", "isolated", "Maison", "Appartement"]:
    paths = []
    for label, inputs in [
        ("addok", ["brest-addok", "reserve-addok"]),
        ("reader", ["brest-" + sys.argv[2], "reserve-" + sys.argv[3]]),
    ]:
        rows = [
            r
            for name in inputs
            for r in json.loads((root / (name + ".json")).read_text())
        ]
        if key == "isolated":
            rows = [r for r in rows if r["isolated"]]
        elif key != "all":
            rows = [r for r in rows if r["kind"] == key]
        path = root / ("pooled-" + label + ".json")
        path.write_text(json.dumps(rows))
        paths.append(path)
        with (out / f"survey-{key}-{label}.json").open("w") as report:
            subprocess.run(
                ["node_modules/.bin/tsx", "bench/score.ts", path, "external", "99999"],
                stdout=report,
                check=True,
            )
    with (out / f"survey-{key}-pairs.json").open("w") as report:
        subprocess.run(
            [sys.executable, "bench/paired_report.py", *paths, "99999"],
            stdout=report,
            check=True,
        )
