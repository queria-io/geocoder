"""Summarize Miniflare process data, keeping raw readings for review."""

import json
import math
import sys
from pathlib import Path

for file in sys.argv[1:]:
    raw = json.loads(Path(file).read_text().strip().splitlines()[-1])
    t = raw.pop("times")
    n = len(t)
    p = [round(sorted(t)[math.ceil(x * n) - 1], 2) for x in (0.5, 0.95, 0.99)]
    print(
        json.dumps(
            dict(
                run=Path(file).name,
                n=n,
                first2=[round(x, 2) for x in t[:2]],
                p509599=p,
                cpuMs=round(raw["cpu"] / n, 2),
                readsMean=raw["reads"] / n,
                bytesMean=raw["bytes"] / n,
                **raw,
            )
        )
    )
