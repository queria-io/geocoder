"""New registry queries split by postal area. No site coordinates or operators."""

import csv
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

states = dict(
    zip(
        [
            "Nordrhein-Westfalen",
            "Bayern",
            "Baden-Württemberg",
            "Niedersachsen",
            "Hessen",
            "Berlin",
            "Rheinland-Pfalz",
            "Schleswig-Holstein",
            "Sachsen",
            "Hamburg",
            "Brandenburg",
            "Thüringen",
            "Sachsen-Anhalt",
            "Mecklenburg-Vorpommern",
            "Bremen",
            "Saarland",
        ],
        [
            "NW",
            "BY",
            "BW",
            "NI",
            "HE",
            "BE",
            "RP",
            "SH",
            "SN",
            "HH",
            "BB",
            "TH",
            "ST",
            "MV",
            "HB",
            "SL",
        ],
        strict=True,
    )
)
previous = {
    "Wesel",
    "Frankfurt am Main",
    "Hannover",
    "Mainz",
    "Rostock",
    "Dresden",
    "Erfurt",
    "Hamburg",
}


def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()


p = Path(sys.argv[1])
with p.open("rb") as f:
    assert (
        hashlib.file_digest(f, "sha256").hexdigest()
        == "99a321c3ae6014b97be267282f8d15a98333d47d9bf373b8fefd4248135ae43d"
    )
counts = Counter()
pool = set()
with p.open(encoding="utf-8-sig", newline="") as f:
    for _ in range(10):
        next(f)
    for row in csv.DictReader(f, delimiter=";"):
        s, n, z, c = [
            row[k].strip() for k in ("Straße", "Hausnummer", "Postleitzahl", "Ort")
        ]
        if c in previous:
            continue
        if (
            not s
            or not c
            or not re.fullmatch(r"\d{5}", z)
            or not re.fullmatch(r"[1-9]\d{0,3}[a-zA-Z]?", n)
        ):
            counts["excluded_format"] += 1
            continue
        st = states[row["Bundesland"]]
        pool.add((st, c, z, s, n))
print(counts, len(pool))
for part, size in [("dev", 1500), ("check", 3000), ("audit", 3000), ("outside", 1000)]:
    options = []
    for r in pool:
        if r[0] in {"BY", "SH", "ST", "SL", "HB"}:
            split = "outside"
        else:
            split = ["dev", "check", "audit"][int(digest("postal3:" + r[2]), 16) % 3]
        if split == part:
            options.append(r)
    sample = sorted(options, key=lambda r: digest("public3:" + json.dumps(r)))[:size]
    assert len(sample) == size
    path = Path(".cache", f"registry-{part}.json")
    path.write_text(json.dumps(sample, ensure_ascii=False))
    print(
        part,
        len(options),
        size,
        len({r[2] for r in sample}),
        hashlib.sha256(path.read_bytes()).hexdigest(),
    )
