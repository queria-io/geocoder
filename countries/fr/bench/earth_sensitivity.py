"""Assess dependence on departments with the primary subset of both panels."""

import json
import random
import sys
from pathlib import Path


def summarize(groups):
    def rate(sample):
        return sum(delta for delta, n in sample) / sum(n for delta, n in sample)

    rng = random.Random(20261230)
    rows = list(groups.values())
    draws = sorted(rate(rng.choices(rows, k=len(rows))) for _ in range(10000))
    return {
        "departments": len(rows),
        "n": sum(n for _, n in rows),
        "difference": rate(rows),
        "equal_department": sum(delta / n for delta, n in rows) / len(rows),
        "ci95_department": [draws[249], draws[9749]],
        "omit_one": {
            key: rate([v for dep, v in groups.items() if dep != key]) for key in groups
        },
    }


groups = {}
for name in sys.argv[1:]:
    source = json.loads(Path(name).read_text())
    for key, values in source.items():
        if key.isdigit():
            if key in groups:
                raise ValueError("Repeated department")
            groups[key] = (values["reader"] - values["addok"], values["n"])
print(json.dumps(summarize(groups), indent=2))
