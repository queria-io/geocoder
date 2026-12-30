"""Score frozen implementations on the same independent-sale inputs and BAN archive."""

import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

from earth_sources import areas, root

continuation = "--continuation" in sys.argv
extension = "--extension" in sys.argv or continuation
series = "continuation" if continuation else "extension"
base = Path.cwd()
bench = base / "bench"
root = root.resolve()
index = root / "index"
if extension:
    index = base / ".cache/bridged"
    root = base / ".cache" / series
    root.mkdir(exist_ok=True)
    areas = ["69"]
output = Path(sys.argv[1]).resolve()
output.mkdir(exist_ok=True, parents=True)
full = root / "test.json"
reports = {}
rows = []
for dep in areas:
    source = (
        base / ".cache/lidar" / f"{series}-check.json"
        if extension
        else root / f"test-{dep}.json"
    )
    part = json.loads(source.read_text())
    if extension:
        earlier = ["dev", "check", "additional-check", "reserve-check"]
        if continuation:
            earlier.append("extension-check")
        prior = {
            (x["city"], x["address"])
            for key in earlier
            for x in json.loads((source.parent / (key + ".json")).read_text())
        }
        if any((x["city"], x["address"]) in prior for x in part):
            raise ValueError("Reused query")

    if dep in {"971", "974"}:
        previous = {
            (x["city"], x["address"])
            for key in ["dev", "check"]
            for x in json.loads((base / f".cache/panel/{dep}-{key}.json").read_text())
        }
        if any((x["city"], x["address"]) in previous for x in part):
            raise ValueError("Repeated regional query")
    if not part or not all(x["dep"] == dep for x in part):
        raise ValueError("Invalid panel")
    rows.extend(part)
if len({(x["lat"], x["lon"]) for x in rows}) != len(rows):
    raise ValueError("Repeated target")
if len({(x["city"], x["address"]) for x in rows}) != len(rows):
    raise ValueError("Repeated input")
full.write_text(json.dumps(rows))
print("input", len(rows), hashlib.sha256(full.read_bytes()).hexdigest(), flush=True)


def run(command, report, **env):
    with report.open("w") as out:
        subprocess.run(
            command, cwd=index, stdout=out, env={**os.environ, **env}, check=True
        )


def save(name, items):
    path = root / f"{name}.json"
    path.write_text(json.dumps(items))
    return path


def verify(items):
    if [{k: v for k, v in r.items() if k != "answers"} for r in items] != rows:
        raise ValueError("Mismatched panel")


reference = []
for dep in areas:
    path = root / ("addok-971-comer.json" if dep == "971" else f"addok-{dep}.json")
    if not path.exists():
        run(
            ["python", bench / "compare.py", dep, full],
            root / "import.log",
            OUTPUT=str(path),
            PANEL_SIZE="99999",
        )
    reference.extend(json.loads(path.read_text()))
    print("reference", dep, len(reference), flush=True)
verify(reference)
reports["addok"] = save("addok", reference)
del reference
tsx = "node_modules/.bin/tsx"
driver = bench / "score.ts"
for tag, rev in [
    ("before", "de358f1c1aa0f421c3b998a4fa6bf85a54c37752"),
    ("suffix", "c2315867b78170948541401603059a7cb1ccdbcd"),
    ("current", None),
]:
    version = driver
    if rev:
        code = subprocess.check_output(
            ["git", "show", rev + ":countries/fr/src/match.ts"], text=True
        )
        (root / f"{tag}.ts").write_text(
            code.replace("../../../worker/", "../../../../worker/").replace(
                "./sdb.generated", "../../src/sdb.generated"
            )
        )
        version = root / f"score-{tag}.ts"
        version.write_text(
            driver.read_text()
            .replace("./commune", "../../bench/commune")
            .replace("../../../worker/", "../../../../worker/")
            .replace("../src/match", "./" + tag)
        )
    result = root / f"results-{tag}.json"
    run(
        [tsx, version, full, "run", "99999"],
        output / f"earth-{tag}.json",
        OUT=str(result),
    )
    verify(json.loads(result.read_text()))
    reports[tag] = result
    print("scored", tag, flush=True)
run([tsx, driver, reports["addok"], "external", "99999"], output / "earth-addok.json")
for a, b in [
    ("before", "suffix"),
    ("suffix", "current"),
    ("addok", "current"),
    ("addok", "suffix"),
]:
    run(
        ["python", bench / "paired_report.py", reports[a], reports[b], "99999"],
        output / f"earth-{a}-{b}.json",
    )
run(
    ["python", bench / "suffix_audit.py", reports["before"], reports["suffix"]],
    output / "earth-suffix-audit.json",
)
if extension:
    raise SystemExit(0)
for method in [
    "whole",
    "single",
    "clipped",
    "overseas",
    "small",
    "whole-small",
    "whole-overseas",
]:
    for tag in ["addok", "current", "suffix", "before"]:
        group = [
            r
            for r in json.loads(reports[tag].read_text())
            if r["method"] == method
            or (method == "overseas" and r["dep"].startswith("97"))
            or (method == "small" and r["small"])
            or (method == "whole-small" and r["method"] == "whole" and r["small"])
            or (
                method == "whole-overseas"
                and r["method"] == "whole"
                and r["dep"].startswith("97")
            )
        ]
        path = save("subset-" + tag, group)
        run(
            [tsx, driver, path, "external", "99999"],
            output / f"earth-{method}-{tag}.json",
        )
    run(
        [
            "python",
            bench / "suffix_audit.py",
            root / "subset-before.json",
            root / "subset-suffix.json",
        ],
        output / f"earth-{method}-suffix-audit.json",
    )
    for a, b in [("addok", "current"), ("before", "suffix"), ("suffix", "current")]:
        run(
            [
                "python",
                bench / "paired_report.py",
                root / f"subset-{a}.json",
                root / f"subset-{b}.json",
                "99999",
            ],
            output / f"earth-{method}-{a}-{b}.json",
        )
