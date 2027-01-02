"""Assemble a local national snapshot from complete SDB regions."""

import argparse
import json
from pathlib import Path

STATES = set(
    """
AK AL AR AZ CA CO CT DC DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO
MS MT NC ND NE NH NJ NM NV NY OH OK OR PA PR RI SC SD TN TX UT VA VT WA WI WV WY
""".split()
)
REQUIRED = STATES | {"US", "LX", "GX", "geo", "suggest"}
OPTIONAL = {"GU", "VI", "MP"}


def inspect(path):
    data = path / "data"
    manifest = data / "manifest.json"
    meta = json.loads(manifest.read_bytes())
    revision = meta["revision"]
    if len(revision) != 64 or any(c not in "0123456789abcdef" for c in revision):
        raise ValueError(f"Invalid SDB revision {path.name}")
    files = [manifest] + [p for p in (data / revision[:16]).rglob("*") if p.is_file()]
    if (
        len(files) != meta["files"]
        or sum(p.stat().st_size for p in files) != meta["bytes"]
    ):
        raise ValueError(f"Incomplete SDB region {path.name}")
    return {k: meta[k] for k in ("revision", "files", "bytes")}


def assemble(base, overlay, output):
    names = {p.name for p in base.iterdir() if p.is_dir()}
    allowed = REQUIRED | OPTIONAL | {"R" + s for s in STATES | OPTIONAL}
    regions = {s: base / s for s in names & allowed}
    for p in overlay.iterdir():
        if p.name not in allowed or not p.is_dir():
            raise ValueError(f"Unexpected overlay {p.name}")
        regions[p.name] = p
    if missing := REQUIRED - regions.keys():
        raise ValueError(f"Missing regions {sorted(missing)}")
    versions = {s: inspect(regions[s]) for s in sorted(regions)}
    output.mkdir(parents=True, exist_ok=False)
    for s, path in regions.items():
        (output / s).symlink_to(path.resolve(), target_is_directory=True)
    return versions


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("base", "overlay", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    print(json.dumps(assemble(args.base, args.overlay, args.output), indent=2))
