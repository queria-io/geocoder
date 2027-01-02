"""Verona matching control, using only numbered accesses in the observed release."""
import csv
import json
from pathlib import Path

root = Path(".cache")
panel = []
with (root / "verona.csv").open() as f:
    for row in csv.DictReader(f):
        if not row["NUM_CIV"].isdigit():
            continue
        suffix = row["ESP"]
        civic = row["NUM_CIV"] + ("/" + suffix if suffix else "")
        panel.append(dict(address=f"{row['NOME_VIA']} {civic}, Verona VR",
                          code="023091", lat=float(row["Y"]), lon=float(row["X"]),
                          kind="suffix" if suffix else "simple", source="verona"))
(root / "verona.json").write_text(json.dumps(panel))

# Compare publisher IDs as well as distances. Run after bench/run.ts verona.
if __name__ == "__main__":
    import sys

    if "--verify" in sys.argv:
        answers = json.loads((root / "it-verona.json").read_bytes())
        with (root / "verona.csv").open() as f:
            ids = [r["ID_OGGETTO"] for r in csv.DictReader(f) if r["NUM_CIV"].isdigit()]
        matches = 0
        for row, target, expected in zip(answers, panel, ids, strict=True):
            if row["address"] != target["address"]:
                raise ValueError("Input mismatch")
            if len(row["answers"]) == 1:
                first = row["answers"][0]
                matches += (first["match_level"] == "address"
                            and first["source"]["dataset"] == "Numerazione civica"
                            and first["source"]["id"] == expected)
        print("Unambiguous publisher ID matches", matches, "of", len(ids))
