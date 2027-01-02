"""Compare the same island inputs, clustering by fiscal label within one commune."""

import json
import math
import os
import random
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

cache = Path(".cache/sxm")
out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)
bench = Path("bench")
driver = bench / "score.ts"
revision = "4c0a0256d9ede46e76c7c92917a5fdbc4cca23d1"
previous = subprocess.check_output(
    ["git", "show", revision + ":countries/fr/src/match.ts"], text=True
)
(cache / "before.ts").write_text(
    previous.replace("../../../worker/", "../../../../worker/").replace(
        "./sdb.generated", "../../src/sdb.generated"
    )
)
prior = cache / "score.ts"
prior.write_text(
    driver.read_text()
    .replace("../../../worker/", "../../../../worker/")
    .replace("./commune", "../../bench/commune")
    .replace("../src/match", "./before")
)


def run(cmd, report, **options):
    with report.open("w") as f:
        subprocess.run(cmd, stdout=f, check=True, env={**os.environ, **options})


def distance(x):
    if not x["answers"]:
        return math.inf
    a = x["answers"][0]
    p, q = map(math.radians, (x["lat"], a["latitude"]))
    dx = math.radians(x["lon"] - a["longitude"]) * math.cos((p + q) / 2)
    return math.floor(6371000 * math.hypot(p - q, dx) + 0.5)


def paired(first, second, threshold):
    rng = random.Random(20261230)
    counts = Counter()
    groups = defaultdict(list)
    for x, y in zip(first, second, strict=True):
        key = x["address"].split(" ", 1)[1].split(" 97150 ")[0]
        a, b = distance(x) <= threshold, distance(y) <= threshold
        groups[key].append(int(b) - int(a))
        if a != b:
            counts["gained" if b else "lost"] += 1
            old = x["answers"][0]["match_level"] if x["answers"] else "missing"
            new = y["answers"][0]["match_level"] if y["answers"] else "missing"
            counts[("gain_" if b else "loss_") + old + "_to_" + new] += 1
    samples = [(sum(v), len(v)) for v in groups.values()]
    draws = []
    for _ in range(2000):
        draw = rng.choices(samples, k=len(samples))
        draws.append(sum(v for v, n in draw) / sum(n for v, n in draw))
    draws.sort()
    return {
        "labels": len(samples),
        "n": len(first),
        "pairs": counts,
        "ci95": [draws[49], draws[1949]],
    }


seen = set()
for split in ("check", "reserve"):
    source = cache / (split + ".json")
    queries = json.loads(source.read_text())
    for x in queries:
        if x["address"] in seen:
            raise ValueError("Reused address")
        seen.add(x["address"])
    results = {}
    for name, script in [("before", prior), ("current", driver), ("addok", driver)]:
        path = cache / (("" if split == "check" else "reserve-") + name + ".json")
        external = name == "addok"
        if "--report-only" not in sys.argv:
            if external:
                run(
                    [sys.executable, bench / "compare.py", "971", source],
                    cache / "import.log",
                    OUTPUT=str(path),
                    PANEL_SIZE="9999",
                )
            run(
                [
                    "node_modules/.bin/tsx",
                    script,
                    path if external else source,
                    "external" if external else "run",
                    "9999",
                ],
                out / f"{split}-{name}.json",
                OUT=str(path),
            )
        rows = json.loads(path.read_text())
        if [{k: v for k, v in x.items() if k != "answers"} for x in rows] != queries:
            raise ValueError("Misaligned rows")
        results[name] = rows
    for ref in ("before", "addok"):
        summary = {
            m: paired(results[ref], results["current"], m) for m in [100, 250, 1000]
        }
        (out / f"{split}-{ref}-paired.json").write_text(json.dumps(summary))
