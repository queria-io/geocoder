"""Verify regional coverage and manifest identity without reading address rows."""

import json, re, sys
from pathlib import Path
from download import root, states, unavailable


def audit():
    regions = {**states(), "78": "VI", "66": "GU", "69": "MP"}
    listing = set(
        re.findall(
            r"tl_2026_(\d{5})_addrfeat.zip", (root / "addrfeat.html").read_text()
        )
    )
    projected = {p.stem for p in (root / "roads").glob("*.parquet")}
    built = set()
    missing = []
    total = 0
    ready = []

    def check(name):
        nonlocal total
        manifest = Path("public/sdb") / name / "data/manifest.json"
        receipt = root / "receipt" / (name + ".json")
        if not manifest.exists() or not receipt.exists():
            missing.append(name)
            return []
        obj = json.loads(receipt.read_text())
        rev = json.loads(manifest.read_text())["revision"]
        if obj["objectPrefix"] != f"indexes/{rev}/{name}/":
            raise ValueError("Revision mismatch for " + name)
        size = sum(p.stat().st_size for p in manifest.parent.rglob("*") if p.is_file())
        if obj.get("bytes", size) != size:
            raise ValueError("Incomplete files for " + name)
        total += size
        ready.append(name)
        return obj.get("roads", [])

    for name in ["US", "geo", "suggest", "LX", "GX"]:
        check(name)
    for code, st in regions.items():
        codes = set(check(st))
        if (
            not {c for c in listing if c.startswith(code)} <= codes
            and (root / "receipt" / ("R" + st + ".json")).exists()
        ):
            codes.update(check("R" + st))
        if any(not c.startswith(code) for c in codes):
            raise ValueError("Wrong state in receipt")
        built.update(codes)
    print(
        "Listed, projected, indexed, bytes",
        len(listing),
        len(projected),
        len(built),
        total,
    )
    print("Missing", missing, "unindexed", len(listing - built))
    expected = listing - unavailable(listing)
    if missing or not listing or expected != projected or built != expected:
        sys.exit(1)
    (root / "regions.txt").write_text(",".join(ready) + "\n")


if __name__ == "__main__":
    audit()
