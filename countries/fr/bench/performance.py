import json
import math
import statistics
import sys
from pathlib import Path

for p in sys.argv[1:]:
    try:
        data = json.loads(Path(p).read_text())
    except (OSError, json.JSONDecodeError):
        continue
    first, *xs, batch = data
    pct = lambda f, xs=xs: sorted(d["ms"] for d in xs)[math.ceil(len(xs) * f) - 1]
    print(
        p.split("/")[-1],
        first["ms"],
        xs[0]["ms"],
        pct(0.5),
        pct(0.95),
        pct(0.99),
        *(
            round(statistics.mean(d[k] for d in xs), 2)
            for k in ["workerdCpuMs", "reads", "bytes", "waves"]
        ),
        max(d["processHwmKiB"] for d in data),
        max(d["heap"] + d["backing"] for d in data),
        batch["ms"],
        batch["workerdCpuMs"],
        sum(d["status"] != 200 for d in data),
        first["workerdCpuMs"],
    )
