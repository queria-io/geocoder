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
if "--mv" in sys.argv:
    path = Path(".cache/registry-mv.json")
    sample = sorted(r for r in pool if r[0] == "MV")
    path.write_text(json.dumps(sample))
    print("mv", len(sample), hashlib.sha256(path.read_bytes()).hexdigest())
    sys.exit(0)

if "--street" in sys.argv:
    pattern = re.compile(
        r"^(?:Dr[.]|Prof[.]|St[.]|Doktor|Professor|Sankt)[ -]|pl[.]$|platz$",
        re.IGNORECASE,
    )
    sample = sorted(r for r in pool if pattern.search(r[3]))
    path = Path(".cache/registry-street.json")
    path.write_text(
        json.dumps([["registry", r[0], r[1], r[2], r[3], r[4]] for r in sample])
    )
    print("street", len(sample), hashlib.sha256(path.read_bytes()).hexdigest())
    sys.exit(0)

if "--doubles" in sys.argv:
    import duckdb

    db = duckdb.connect(config={"memory_limit": "1GB", "threads": 1})
    db.execute(Path("models/entries.sql").read_text().split("create macro cell")[0])
    variants = set()
    for z, city in db.sql(
        "select plz, norm(locality) from '.cache/DE.parquet'"
    ).fetchall():
        if city and 7 <= len(city) <= 8:
            for i in range(1, len(city)):
                if city[i].isalpha() and city[i] == city[i - 1]:
                    variants.add((z, city[:i] + city[i + 1 :]))
    names = dict(
        db.execute(
            "select c,norm(c) from unnest(?) t(c)", [sorted({r[1] for r in pool})]
        ).fetchall()
    )
    sample = sorted(r for r in pool if (r[2], names[r[1]]) in variants)
    path = Path(".cache/registry-doubles.json")
    path.write_text(json.dumps(sample, ensure_ascii=False))
    print("doubles", len(sample), hashlib.sha256(path.read_bytes()).hexdigest())
    sys.exit(0)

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
