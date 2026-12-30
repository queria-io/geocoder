"""Run a fixed split locally. Only aggregate scores go to the supplied report folder."""

import argparse
import json
import os
import subprocess
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("split", choices=["dev", "check", "brest"])
parser.add_argument("reports", type=Path)
parser.add_argument("--tag", default="reader")
args = parser.parse_args()
base = Path.cwd()
root = base / ".cache/panel"
brest = args.split == "brest"
folder = base / (".cache/finistere" if brest else ".cache/regions")
areas = ["29"] if brest else ["08", "53", "61", "971", "974"]
panel = []
reference = []
bench = base / "bench"
for dep in areas:
    source = root / (dep + "-" + ("check" if brest else args.split) + ".json")
    panel.extend(json.loads(source.read_text()))
    out = source.with_name(source.stem + "-addok.json")
    if not out.exists():
        subprocess.run(
            ["python", bench / "compare.py", dep, source],
            cwd=folder,
            env={**os.environ, "OUTPUT": str(out), "PANEL_SIZE": "99999"},
            check=True,
        )
    reference.extend(json.loads(out.read_text()))
if [{k: v for k, v in row.items() if k != "answers"} for row in reference] != panel:
    raise ValueError("Rebuild reference for changed split")
raw = root / (args.split + ".json")
raw.write_text(json.dumps(panel))
old = root / (args.split + "-addok.json")
old.write_text(json.dumps(reference))
new = root / (args.split + "-" + args.tag + ".json")
if new == old:
    raise ValueError("Reserved name")
args.reports.mkdir(exist_ok=True, parents=True)
for path, mode, tag in [(old, "external", "addok"), (raw, "run", args.tag)]:
    with (args.reports / f"regional-{args.split}-{tag}.json").open("w") as f:
        subprocess.run(
            ["node_modules/.bin/tsx", bench / "score.ts", path, mode, "99999"],
            cwd=folder,
            env={**os.environ, "OUT": str(new)},
            stdout=f,
            check=True,
        )
with (args.reports / f"regional-{args.split}-{args.tag}-pairs.json").open("w") as f:
    subprocess.run(
        ["python", bench / "paired_report.py", old, new, "99999"], stdout=f, check=True
    )
