"""Secondary summaries over two fixed geographic samples, without retuning."""

import json
import subprocess
import sys
from pathlib import Path

output = Path(sys.argv[1])
output.mkdir(parents=True, exist_ok=True)
base = Path(".cache")
bench = Path(__file__).parent
for name, keep in [
    ("whole", lambda row: True),
    ("small", lambda row: row["small"]),
    ("overseas", lambda row: row["dep"].startswith("97")),
    ("other", lambda row: row["dep"] != "24"),
]:
    files = {}
    for tag in ("addok", "results-current", "results-suffix", "results-before"):
        rows = []
        for panel in ("earth", "replication"):
            rows.extend(
                row
                for row in json.loads((base / panel / (tag + ".json")).read_text())
                if row["method"] == "whole" and keep(row)
            )
        if len({(r["city"], r["address"]) for r in rows}) != len(rows):
            raise ValueError("Reused query")
        files[tag] = base / f"pool-{tag}.json"
        files[tag].write_text(json.dumps(rows))
    for left, right in (
        ("addok", "results-current"),
        ("results-suffix", "results-current"),
        ("results-before", "results-suffix"),
    ):
        with (output / f"{name}-{left}-{right}.json").open("w") as out:
            subprocess.run(
                [
                    sys.executable,
                    bench / "paired_report.py",
                    files[left],
                    files[right],
                    "99999",
                ],
                stdout=out,
                check=True,
            )
