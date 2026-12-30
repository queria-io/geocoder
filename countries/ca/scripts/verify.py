"""Check a complete local release and print a content inventory. No network."""
import hashlib
import json
import os
from pathlib import Path
import re
from zipfile import ZipFile

from yukon import LAYERS
from survey import LAYERS as SURVEY


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def check_file(path, expected):
    if path.is_symlink() or digest(path) != expected:
        raise ValueError(f"Unexpected content in {path}")


def check_stage(root, statcan):
    pins = (statcan / "pipelines/geo.sha256").read_text().splitlines()
    extracts = {}
    for line in pins:
        sha, name = line.split()
        base = "oda/" + name[4:6] if name.startswith("ODA") else "nrn/" + name[:2].upper()
        extracts[base] = (name, sha, statcan / "pipelines/geo.py")
    nar_pin = statcan / "pipelines/nar.sha256"
    sha, name = nar_pin.read_text().split()
    for region in "AB BC MB NB NL NS NT NU ON PE QC SK YT".split():
        extracts["nar/" + region] = (name, sha, nar_pin.with_suffix(".py"))
    for layer, (name, sha) in LAYERS.items():
        extracts["yukon/" + layer] = (name, sha, Path("scripts/yukon.py"))
    for name, (_, sha) in SURVEY.items():
        extracts["openmb/" + Path(name).stem] = ("openmb/" + name, sha, Path("scripts/survey.py"))
    if len(extracts) != 40:
        raise ValueError("Check the expected distribution set")
    results = {}
    verified = set()
    for base, (name, sha, script) in sorted(extracts.items()):
        if (name, sha) not in verified:
            check_file(root / name, sha)
            verified.add((name, sha))
        raw, transform, parquet = (root / (base + ".ok")).read_text().split()
        if (raw, transform) != (sha, digest(script)):
            raise ValueError(f"Stale receipt for {name}")
        check_file(root / (base + ".parquet"), parquet)
        results[base] = {"archive": sha, "stage": parquet}
    with ZipFile(root / "ODA_NT_v1.zip") as archive:
        notices, = [n for n in archive.namelist() if n.endswith("Data_Sources.csv")]
        check_file(root / "oda/Data_Sources.csv", hashlib.sha256(archive.read(notices)).hexdigest())
    return results


def check_indexes(folder):
    inventory = {}
    regions = "AB BC MB NB NL NS NT NU ON PE QC SK YT".split()
    for region in regions + [p + r for p in ("NAR-", "AUX-") for r in regions] + ["GRID-MB"]:
        root = folder / region
        manifest = root / "manifest.json"
        doc = json.loads(manifest.read_bytes())
        if not re.fullmatch("[a-f0-9]{64}", doc["revision"]):
            raise ValueError(region)
        version = root / doc["revision"][:16]
        files = [p for p in version.rglob("*") if p.is_file()]
        if (not files or len(files) + 1 != doc["files"]
                or manifest.stat().st_size + sum(p.stat().st_size for p in files) != doc["bytes"]):
            raise ValueError(f"Incomplete release for {region}")
        for p in sorted(files) + [manifest]:
            if p.is_symlink() or not p.resolve().is_relative_to(folder.resolve()):
                raise ValueError(p)
            inventory[p.relative_to(folder).as_posix()] = {
                "bytes": p.stat().st_size, "sha256": digest(p)
            }
    return inventory


if __name__ == "__main__":
    inputs = check_stage(Path(os.getenv("STATCAN_GEO", ".cache/data")),
                         Path(os.getenv("STATCAN_REPO", "../../../dataset-statcan")))
    files = check_indexes(Path("public"))
    print(json.dumps({"inputs": inputs, "objects": files,
                      "bytes": sum(item["bytes"] for item in files.values())}, indent=2))
