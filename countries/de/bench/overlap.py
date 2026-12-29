"""Audit panel leakage without printing individual addresses."""

import json
from pathlib import Path

root = Path(".cache")


def load(panel):
    return json.loads((root / (panel + ".json")).read_text())


def compare(left, right):
    a, b = load(left), load(right)
    checks = {}
    for key in [
        ("oid",),
        ("municipality",),
        ("lat", "lon"),
        ("plz", "street", "number"),
        ("municipality", "street", "number"),
    ]:

        def values(rows, key=key):
            return {tuple(row[k] for k in key) for row in rows}

        checks["+".join(key)] = len(values(a) & values(b))
    return checks


print(
    json.dumps(
        {
            "dev_check": compare("sl-dev", "sl-check"),
            "check_reserve": compare("sl-check-paired", "sl-reserve"),
            "dev_reserve": compare("sl-dev", "sl-reserve"),
        },
        indent=2,
    )
)
