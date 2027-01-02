"""Evaluate the frozen pre-survey reader and Addok on matched, disjoint splits."""

import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

folder = Path(".cache/lidar").resolve()
driver = Path("bench/score.ts").resolve()
bridged = "--bridge" in sys.argv
early = Path(".cache/bridged" if bridged else ".cache/early")
holdout = "additional-check" if bridged else "check"
prefix = "bridge-" if bridged else ""
panels = {k: json.loads((folder / f"{k}.json").read_text()) for k in ["dev", holdout]}
if not all(panels.values()):
    raise ValueError("Both panels required")
if {r["city"] for r in panels["dev"]} & {r["city"] for r in panels[holdout]}:
    raise ValueError("Town leakage")
all_rows = panels["dev"] + panels[holdout]
combined = folder / (prefix + "all.json")
combined.write_text(json.dumps(all_rows))
out = folder / (prefix + "combined-reference.json")
with (folder / "run.log").open("w") as log:
    subprocess.run(
        [sys.executable, str(Path("bench/compare.py").resolve()), "69", str(combined)],
        env={**os.environ, "OUTPUT": str(out), "PANEL_SIZE": str(len(all_rows))},
        cwd=early,
        stdout=log,
        stderr=log,
        check=True,
    )
answers = json.loads(out.read_text())
if [{k: v for k, v in r.items() if k != "answers"} for r in answers] != all_rows:
    raise ValueError("Unpaired outputs")
for key, rows in panels.items():
    source = folder / f"{key}.json"
    key = prefix + key
    reference = folder / f"{key}-reference.json"
    reference.write_text(json.dumps(answers[: len(rows)]))
    answers = answers[len(rows) :]
    reader = folder / f"{key}-reader.json"
    for label, file, mode in [
        ("reference", reference, "external"),
        ("reader", source, "run"),
    ]:
        with (folder / f"{key}-{label}-metrics.json").open("w") as f:
            subprocess.run(
                ["node_modules/.bin/tsx", str(driver), str(file), mode, str(len(rows))],
                env={**os.environ, "OUT": str(reader)},
                cwd=early,
                stdout=f,
                check=True,
            )
    with (folder / f"{key}-pairs.json").open("w") as f:
        subprocess.run(
            [
                sys.executable,
                "bench/paired_report.py",
                str(reference),
                str(reader),
                str(len(rows)),
            ],
            stdout=f,
            check=True,
        )
    print(
        key,
        len(rows),
        len({r["city"] for r in rows}),
        hashlib.sha256(source.read_bytes()).hexdigest(),
        flush=True,
    )
