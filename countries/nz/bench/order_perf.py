"""Compare two bundled Workers with the same index. Run from countries/nz."""
import json
import math
import os
from pathlib import Path
import statistics
import subprocess
import sys

folder, baseline = map(Path, sys.argv[1:3])
form = sys.argv[3] if len(sys.argv) > 3 else "swapped"
old_index = sys.argv[4] if len(sys.argv) > 4 else "public"


def load(name):
    return json.loads((folder / name).read_bytes())


out = {}
for method, bundle in [("latest", ".cache/worker.mjs"), ("base", str(baseline))]:
    for suffix in ["0", "100", "batch"]:
        batch = suffix == "batch"
        n = 250 if batch else 50
        name = method + "-" + suffix
        sample = folder / f"{form}-{n}.json"
        sample.write_text(json.dumps(load(form + ".json")[:n]))
        subprocess.run(
            ["node", "bench/run.mjs", sample, folder / (name + ".json"),
             "workerd", "0" if batch else suffix],
            env=dict(os.environ, BUNDLE=bundle, INDEX_ROOT=old_index if method == "base" else "public", BATCH="25" if batch else "1"),
            check=True,
        )
        if load(name + ".json") != load(method + "-" + form + ".json")[:n]:
            raise ValueError("Different Worker predictions")
        a = load(name + ".json.stats")
        t = sorted(x["ms"] for x in a)
        row = dict(
            n=len(a), first=a[0]["ms"], second=a[1]["ms"],
            peakKiB=max(x["workerdPeakKiB"] for x in a),
            errors=sum(x["status"] != 200 for x in a),
            cpu=statistics.mean(x["ticks"] for x in a) * 1000 / os.sysconf("SC_CLK_TCK"),
        )
        for q in [50, 95, 99]:
            row[f"p{q}"] = t[math.ceil(q * len(t) / 100) - 1]
        for k in ("reads", "waves", "bytes"):
            row[k] = statistics.mean(x[k] for x in a)
        out[name] = row
(folder / "performance.json").write_text(json.dumps(out, indent=2))
