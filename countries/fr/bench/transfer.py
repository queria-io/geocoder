"""Paired evaluation on untouched rural sales or the overseas check tail."""

import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

base = Path.cwd()
bench = base / "bench"
panel = sys.argv[1]
if panel not in {"rural", "overseas", "islands", "footprints", "worldcover"}:
    raise ValueError("Unknown panel")
reports = Path(sys.argv[2]).resolve()
reports.mkdir(exist_ok=True, parents=True)
cache = base / ".cache" / panel
cache.mkdir(exist_ok=True)
rural = panel == "rural"
index = base / ".cache/regions" if rural else base
departments = ["08", "53", "61"] if rural else ["971", "972", "973", "974"]
rows = []
check = [] if panel != "overseas" else json.loads(Path(".cache/check.json").read_text())


def identity(row):
    return (row["city"], row["address"])


for dep in departments:
    if panel in {"islands", "footprints", "worldcover"}:
        part = json.loads((cache / f"test-{dep}.json").read_text())
        folder = "earth" if dep in {"972", "973"} else "replication"
        excluded = {
            identity(x)
            for x in json.loads(Path(f".cache/{folder}/test-{dep}.json").read_text())
        }
        if panel == "footprints":
            excluded.update(
                identity(x)
                for x in json.loads(Path(f".cache/islands/test-{dep}.json").read_text())
            )
    elif rural:
        part = json.loads((cache / f"test-{dep}.json").read_text())
        excluded = {
            identity(x)
            for split in ("dev", "check")
            for x in json.loads(Path(f".cache/panel/{dep}-{split}.json").read_text())
        }
    else:
        subset = [row for row in check if row["dep"] == dep]
        excluded = {identity(x) for x in subset[:100]}
        part = subset[100:]
    if not part or any(identity(x) in excluded or x["dep"] != dep for x in part):
        raise ValueError("Invalid split")
    rows.extend(part)
if len({identity(x) for x in rows}) != len(rows):
    raise ValueError("Repeated query")
full = cache / "transfer.json"
full.write_text(json.dumps(rows))
(reports / "cohort.txt").write_text(
    f"{len(rows)} {hashlib.sha256(full.read_bytes()).hexdigest()}\n"
)


def run(command, output, **env):
    with output.open("w") as out:
        subprocess.run(
            command, stdout=out, cwd=index, check=True, env={**os.environ, **env}
        )


def verify(items):
    if [{k: v for k, v in r.items() if k != "answers"} for r in items] != rows:
        raise ValueError("Misaligned responses")


ref = []
for dep in departments:
    path = cache / (
        "reference-971-comer.json" if dep == "971" else f"reference-{dep}.json"
    )
    if not path.exists():
        run(
            [sys.executable, bench / "compare.py", dep, full],
            cache / "import.log",
            OUTPUT=str(path),
            PANEL_SIZE="99999",
        )
    ref.extend(json.loads(path.read_text()))
    print("reference", dep, len(ref), flush=True)
verify(ref)
if "--reference-only" in sys.argv:
    raise SystemExit(0)
paths = {"addok": cache / "ref.json"}
paths["addok"].write_text(json.dumps(ref))
driver = bench / "score.ts"
old = subprocess.check_output(
    [
        "git",
        "show",
        "5640a74acf6152d960fd8fe88c45b33f9f47bc16:countries/fr/src/match.ts",
    ],
    text=True,
)
(cache / "prior.ts").write_text(
    old.replace("../../../worker/", "../../../../worker/").replace(
        "./sdb.generated", "../../src/sdb.generated"
    )
)
prior = cache / "score.ts"
prior.write_text(
    driver.read_text()
    .replace("./commune", "../../bench/commune")
    .replace("../../../worker/", "../../../../worker/")
    .replace("../src/match", "./prior")
)
tsx = "node_modules/.bin/tsx"
for tag, script in [("previous", prior), ("current", driver)]:
    paths[tag] = cache / f"{tag}.json"
    run(
        [tsx, script, full, "run", "99999"],
        reports / f"{tag}.json",
        OUT=str(paths[tag]),
    )
    verify(json.loads(paths[tag].read_text()))
    print("reader", tag, flush=True)
run([tsx, driver, paths["addok"], "external", "99999"], reports / "addok.json")
subsets = ["all", "whole", "whole-small"] if rural else ["all", *departments]
if panel in {"islands", "worldcover"}:
    subsets.append("whole")
for subset in subsets:
    files = {}
    for tag, path in paths.items():
        items = json.loads(path.read_text())
        selected = [
            x
            for x in items
            if subset == "all"
            or x["dep"] == subset
            or (
                x.get("method") == "whole"
                and (subset == "whole" or (subset == "whole-small" and x["small"]))
            )
        ]
        files[tag] = cache / f"subset-{tag}.json"
        files[tag].write_text(json.dumps(selected))
        if subset != "all":
            run(
                [tsx, driver, files[tag], "external", "99999"],
                reports / f"{subset}-{tag}.json",
            )
    for tag in ("addok", "previous"):
        run(
            [
                sys.executable,
                bench / "paired_report.py",
                files[tag],
                files["current"],
                "99999",
            ],
            reports / f"{subset}-{tag}-pairs.json",
        )
    run(
        [sys.executable, bench / "audit.py", files["previous"], files["current"]],
        reports / f"{subset}-audit.json",
    )
