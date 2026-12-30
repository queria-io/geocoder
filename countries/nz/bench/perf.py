"""Aggregate Linux workerd counters, leaving individual requests private."""

import json, sys, statistics, math, os
from pathlib import Path

stats = {}
for name in ("nz-0", "nz-100", "jp-0", "jp-100", "batch"):
    rows = json.loads((Path(sys.argv[1]) / (name + ".json.stats")).read_text())
    times = sorted(r["ms"] for r in rows)
    n = len(rows)
    result = dict(
        n=n,
        first=rows[0]["ms"],
        second=rows[1]["ms"],
        errors=sum(r["status"] != 200 for r in rows),
    )
    for p in (50, 95, 99):
        result["p" + str(p)] = times[math.ceil(n * p / 100) - 1]
    for k in ("reads", "bytes", "waves"):
        result[k] = statistics.mean(r[k] for r in rows)
    result["cpu_ms"] = (
        statistics.mean(r["ticks"] for r in rows) * 1000 / os.sysconf("SC_CLK_TCK")
    )
    result["peak_kib"] = max(r["workerdPeakKiB"] for r in rows)
    stats[name] = result
print(json.dumps(stats, indent=2))
