"""Paired response changes by postal cluster. Never publish row-level data."""

import json
from collections import Counter
from pathlib import Path

import numpy as np

cache = Path(".cache")
seen = set()
totals = Counter()
extra = Counter()
changes = Counter()
sizes = Counter()
out = {}
for panel in ("dev", "check", "audit", "outside"):
    stem = "registry-" + panel
    data, base, final = [
        json.loads((cache / (stem + s)).read_text())
        for s in (".json", "-base.ids", "-final.ids")
    ]
    postcodes = {r[2] for r in data}
    if panel != "outside":
        assert not seen.intersection(postcodes)
        seen.update(postcodes)
    added = Counter()
    kept = Counter()
    wrong = Counter()
    for (st, city, z, street, n), before, after in zip(data, base, final, strict=True):
        if before:
            assert before == after
            kept[st] += 1
        elif after:
            added[st] += 1
            if not after.startswith(st + ":"):
                wrong[st] += 1
        if panel in ("check", "audit"):
            totals[st] += 1
            sizes[z] += 1
            if not before and after:
                changes[z] += 1
                extra[st] += 1
    out[panel] = {
        "n": len(data),
        "unchanged": kept,
        "added": added,
        "addedWrongState": wrong,
    }
rng = np.random.default_rng(913)
zips = sorted(sizes)
counts = np.array([sizes[z] for z in zips])
deltas = np.array([changes[z] for z in zips])
boot = []
for _ in range(50):
    i = rng.integers(len(zips), size=(100, len(zips)))
    boot.extend(100 * deltas[i].sum(axis=1) / counts[i].sum(axis=1))
out["confirm"] = {
    "n": totals,
    "added": extra,
    "clusters": len(zips),
    "pp": round(100 * sum(extra.values()) / sum(totals.values()), 3),
    "interval": np.quantile(boot, [0.025, 0.975]).round(3).tolist(),
}
print(json.dumps(out, indent=2, sort_keys=True))
