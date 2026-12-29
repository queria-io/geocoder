"""Paired differences over fixed sites. Resample whole streets, not individual trees."""

import json
import re
import unicodedata
from pathlib import Path

import numpy as np

cache = Path(".cache")


def load(name):
    return json.loads((cache / name).read_text())


def fold(street):
    s = (
        unicodedata.normalize("NFC", street)
        .casefold()
        .replace("ä", "ae")
        .replace("ö", "oe")
        .replace("ü", "ue")
    )
    return re.sub("str$", "strasse", re.sub("[^a-z0-9]", "", s))


out = []
seen = set()
for split in ("dev", "check", "audit"):
    panel = "front-" + split
    data = load(panel + ".json")
    roads, groups = np.unique(
        [fold(row["street"]) for row in data], return_inverse=True
    )
    assert not seen.intersection(roads)
    seen.update(roads)
    n = len(data)
    length = np.bincount(groups)
    draw = np.random.default_rng(25119).integers(len(roads), size=(5000, len(roads)))
    for mode in ["plain", "first", "district"]:
        a, b = (np.array(load(f"{panel}-{mode}-{k}.hits")) for k in ("de", "nominatim"))
        assert len(a) == len(b) == n
        sums = np.bincount(groups, weights=a - b)
        boot = 100 * sums[draw].sum(axis=1) / length[draw].sum(axis=1)
        out.append(
            {
                "sample": split,
                "mode": mode,
                "n": n,
                "both": int((a * b).sum()),
                "onlyDE": int((a > b).sum()),
                "onlyNominatim": int((b > a).sum()),
                "neither": int(((a + b) == 0).sum()),
                "deltaPP": round(float((a - b).mean() * 100), 2),
                "interval": np.quantile(boot, [0.025, 0.975]).round(2).tolist(),
            }
        )
print(json.dumps(out, indent=2))
