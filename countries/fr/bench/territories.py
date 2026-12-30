"""Refresh the Guadeloupe comparison without mixing rows or altering labels."""

import json
import os
import subprocess
import sys
from pathlib import Path

cache = Path(".cache/surveyS")
cache.mkdir(exist_ok=True)
output = Path(sys.argv[1])
output.mkdir(exist_ok=True, parents=True)
bench = Path("bench")
panel = cache / "panel.json"
updated = cache / "addok.json"
groups = ["overseas", "footprints", "islands", "rFast"]


def source(name):
    return (
        Path(".cache/rFast.json")
        if name == "rFast"
        else Path(".cache") / name / "transfer.json"
    )


def query(row):
    return {k: v for k, v in row.items() if k != "answers"}


rows = [
    query(row)
    for name in groups
    for row in json.loads(source(name).read_text())
    if row["dep"] == "971"
]
panel.write_text(json.dumps(rows))
if not updated.exists():
    with (cache / "import.log").open("w") as out:
        subprocess.run(
            [sys.executable, bench / "compare.py", "971", panel],
            check=True,
            stdout=out,
            env={**os.environ, "OUTPUT": str(updated), "PANEL_SIZE": "99999"},
        )
answers = json.loads(updated.read_text())
if [query(x) for x in answers] != rows:
    raise ValueError("Stale comparison")
iterator = iter(answers)


def save(args, path):
    with (output / path).open("w") as f:
        subprocess.run(args, check=True, stdout=f)


for name in groups:
    national = name == "rFast"
    ref = (
        Path(".cache/reference.json") if national else source(name).parent / "ref.json"
    )
    current = source(name) if national else source(name).parent / "current.json"
    corrected = cache / (name + ".json")
    result = []
    for item in json.loads(ref.read_text()):
        if item["dep"] == "971":
            answer = next(iterator)
            if query(item) != query(answer):
                raise ValueError("Unpaired query")
            item = answer
        result.append(item)
    corrected.write_text(json.dumps(result))
    for tag, path in [("reader", current), ("addok", corrected)]:
        save(
            ["node_modules/.bin/tsx", bench / "score.ts", path, "external", "99999"],
            f"{name}-{tag}.json",
        )
    save(
        [sys.executable, bench / "paired_report.py", corrected, current, "99999"],
        f"{name}-pairs.json",
    )
if next(iterator, None) is not None:
    raise ValueError("Unused queries")
